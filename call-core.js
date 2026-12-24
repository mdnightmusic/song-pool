/* One call between two people. No screens here (call-ui.js has those).
   Sound and picture go straight between the two devices, encrypted. The database only introduces them:
   calls/{caller} holds the two connection notes while a call is on, and is deleted when it ends.
   Three lanes are set up at the start (voice, picture, sound from a shared screen), so turning the camera
   on or sharing a screen only swaps what's in a lane, with nothing to agree on again. */
const HELP = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }]; /* tells each side its own public address */
const RING = 40000, wait = ms => new Promise(r => setTimeout(r, ms));
export const canCall = () => !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
export const canShare = () => !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
export const mediaError = (e, what) => e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? `Song Pool isn't allowed to use your ${what}. Allow it in your browser or device settings.` : e && e.name === "NotFoundError" ? `No ${what} was found.` : e && e.name === "NotReadableError" ? `Another app is using your ${what}.` : (e && e.message) || "That didn't work.";
const voice = id => ({ echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(id ? { deviceId: { exact: id } } : {}) });
const picture = o => ({ width: { ideal: 1280 }, height: { ideal: 720 }, ...(o.id ? { deviceId: { exact: o.id } } : { facingMode: o.back ? "environment" : "user" }) });

/* x: { db, me, doc, setDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp }. from: the caller's id. */
export async function openCall(x, { from, to, cid, kind, offer, mic }) {
  const out = from === x.me, ref = x.doc(x.db, "calls", from), pc = new RTCPeerConnection({ iceServers: HELP });
  const call = { cid, from, to, other: out ? to : from, kind, out, state: out ? "ringing" : "joining", since: 0, why: "", mic: true, cam: false, screen: false, them: { mic: true, cam: false, screen: false }, back: false, local: null, remote: new MediaStream(), remoteScreen: new MediaStream() };
  const subs = new Set(), tell = () => subs.forEach(f => f(call)); call.on = f => { subs.add(f); f(call); return () => subs.delete(f); };
  let n = 0, applied = -1, over = false, camTrack = null, screenTracks = [], timers = [], lost = 0, off = () => {}, restarting = false;
  const later = (f, ms) => { const t = setTimeout(f, ms); timers.push(t); return t; }, lanes = () => pc.getTransceivers();
  const notes = pc.createDataChannel("notes", { negotiated: true, id: 0 }), sayState = () => { if (notes.readyState === "open") notes.send(JSON.stringify({ mic: call.mic, cam: call.cam, screen: call.screen })); };
  notes.onopen = sayState; notes.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (_) { return; } if (m.bye) return finish("ended"); call.them = { mic: !!m.mic, cam: !!m.cam, screen: !!m.screen }; tell(); };
  const settled = async () => { const end = Date.now() + 2500; while (pc.iceGatheringState !== "complete" && Date.now() < end) await wait(40); return pc.localDescription.sdp; };
  const track = s => s.getAudioTracks()[0];
  const wire = () => { const [a, v, s] = lanes().map(t => t.receiver.track); call.remote = new MediaStream([a, v]); call.remoteScreen = new MediaStream([s]); };

  function finish(why) {
    if (over) return; over = true; call.why = why; call.secs = call.since ? Math.round((Date.now() - call.since) / 1000) : 0; call.state = "ended";
    off(); timers.forEach(clearTimeout); clearTimeout(lost); [camTrack, call.micTrack, ...screenTracks].forEach(t => t && t.stop()); try { notes.close(); } catch (_) {} pc.close(); tell(); subs.clear();
    setTimeout(() => x.getDoc(ref).then(d => { if (d.exists() && d.data().cid === cid) return x.deleteDoc(ref); }).catch(() => {}), out ? 1500 : 5000); /* the notes hold network addresses: don't leave them lying about */
  }
  call.hang = (why = "ended") => { if (over) return; try { if (notes.readyState === "open") notes.send('{"bye":1}'); } catch (_) {} x.updateDoc(ref, { state: "ended", why, by: x.me }).catch(() => {}); setTimeout(() => finish(why), 60); };

  /* A dropped line: the caller offers a fresh route, on the same call. */
  async function again() {
    if (over || !out || restarting || call.state === "ringing") return; restarting = true;
    try { await pc.setLocalDescription(await pc.createOffer({ iceRestart: true })); const sdp = await settled(); if (!over) { n++; await x.updateDoc(ref, { offer: sdp, n }); } } catch (e) { console.warn("call:", e); } finally { restarting = false; }
  }
  pc.onconnectionstatechange = () => {
    if (over) return; const s = pc.connectionState;
    if (s === "connected") { clearTimeout(lost); lost = 0; call.since = call.since || Date.now(); call.state = "on"; tell(); }
    else if ((s === "disconnected" || s === "failed") && call.state !== "ringing") { if (call.since) call.state = "again"; tell(); if (!lost) lost = setTimeout(() => call.hang("lost"), 30000); if (s === "failed") again(); else later(() => { if (pc.connectionState === "disconnected") again(); }, 3000); }
  };
  addEventListener("online", again); subs.add(c => { if (c.state === "ended") removeEventListener("online", again); });

  const useMic = async id => { const s = await navigator.mediaDevices.getUserMedia({ audio: voice(id) }), t = track(s); t.enabled = call.mic; if (over) return t.stop(); await lanes()[0].sender.replaceTrack(t); if (call.micTrack && call.micTrack !== t) call.micTrack.stop(); call.micTrack = t; };
  const showing = () => { call.local = call.screen ? new MediaStream([screenTracks[0]]) : call.cam ? new MediaStream([camTrack]) : null; };
  call.setMic = on => { call.mic = on; if (call.micTrack) call.micTrack.enabled = on; sayState(); tell(); };
  call.setCam = async (on, o = {}) => {
    if (on) { const t = (await navigator.mediaDevices.getUserMedia({ video: picture({ back: call.back, ...o }) })).getVideoTracks()[0]; if (over) return t.stop(); if (camTrack) camTrack.stop(); camTrack = t; t.onended = () => { if (camTrack === t) call.setCam(false); }; if (!call.screen) await lanes()[1].sender.replaceTrack(t); }
    else { if (camTrack) camTrack.stop(); camTrack = null; if (!call.screen && !over) await lanes()[1].sender.replaceTrack(null); }
    call.cam = on; showing(); sayState(); tell();
  };
  call.flip = () => { call.back = !call.back; if (camTrack) camTrack.stop(); return call.setCam(true); }; /* phones: one camera at a time */
  call.useMic = useMic; call.useCam = id => call.setCam(true, { id });
  call.share = async on => {
    if (on) { const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); if (over) return s.getTracks().forEach(t => t.stop());
      screenTracks = [s.getVideoTracks()[0], track(s)].filter(Boolean); screenTracks[0].contentHint = "detail"; screenTracks[0].onended = () => call.share(false); await lanes()[1].sender.replaceTrack(screenTracks[0]); await lanes()[2].sender.replaceTrack(track(s) || null); }
    else { screenTracks.forEach(t => { t.onended = null; t.stop(); }); screenTracks = []; if (!over) { await lanes()[1].sender.replaceTrack(camTrack); await lanes()[2].sender.replaceTrack(null); } }
    call.screen = on; showing(); sayState(); tell();
  };
  call.pc = pc;

  try {
    if (out) {
      for (const k of ["audio", "video", "audio"]) pc.addTransceiver(k, { direction: "sendrecv" });
      call.micTrack = mic; await lanes()[0].sender.replaceTrack(mic); wire(); await pc.setLocalDescription(await pc.createOffer());
      await x.setDoc(ref, { from, to, cid, kind, state: "ringing", at: x.serverTimestamp(), offer: await settled(), n: 0 });
      later(() => { if (call.state === "ringing") call.hang("missed"); }, RING);
    } else {
      await pc.setRemoteDescription({ type: "offer", sdp: offer }); lanes().forEach(t => { t.direction = "sendrecv"; }); call.micTrack = mic; await lanes()[0].sender.replaceTrack(mic); wire();
      await pc.setLocalDescription(await pc.createAnswer()); await x.updateDoc(ref, { state: "live", answer: await settled(), an: 0 }); applied = 0;
      later(() => { if (!call.since) call.hang("failed"); }, 25000);
    }
  } catch (e) { finish("failed"); throw e; }
  off = x.onSnapshot(ref, async d => {
    if (over) return; const v = d.exists() ? d.data() : null;
    if (!v || v.cid !== cid) { if (!d.metadata || !d.metadata.fromCache) finish("ended"); return; }
    if (v.state === "ended") return finish(v.why || "ended");
    try {
      if (out && v.state === "live" && v.answer && v.an === n && applied !== n) { applied = n; if (call.state === "ringing") { call.state = "joining"; later(() => { if (!call.since) call.hang("failed"); }, 25000); } await pc.setRemoteDescription({ type: "answer", sdp: v.answer }); tell(); }
      if (!out && v.n > applied) { applied = v.n; await pc.setRemoteDescription({ type: "offer", sdp: v.offer }); await pc.setLocalDescription(await pc.createAnswer()); const answer = await settled(); if (!over) await x.updateDoc(ref, { answer, an: applied }); }
    } catch (e) { console.warn("call:", e); }
  }, () => finish("failed"));
  return call;
}
