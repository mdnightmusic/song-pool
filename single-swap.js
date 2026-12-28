// New sound under a single that's already out. Its name, likes and comments stay, on the profile and in the feed.
/* app: what this file needs from app.js. See where it's called there. */
export function setup(app) {
  /* s: the single, with its id. file: what was chosen. → what to say when it's done */
  async function swap(s, file, bar) {
    app.needNet();
    const was = [...app.pathsOf([{ storagePath: s.storagePath, audioUrl: s.audioUrl }])], at = app.doc(app.db, "users", app.me, "singles", s.id), post = s.postId ? app.doc(app.db, "posts", s.postId) : null;
    const d = await app.prepare(file, `users/${app.seg()}/singles`, bar), sound = { made: d.made || "", fileName: d.fileName, fileType: "audio/mpeg", fileSize: d.fileSize, audioUrl: d.audioUrl || "", storagePath: d.storagePath || "", dataUrl: "" };
    if (!sound.audioUrl) throw new Error("That file couldn't be uploaded. Try again.");
    try {
      const both = app.writeBatch(app.db), there = post && (await app.getDoc(post)).exists();
      both.update(at, sound); if (there) both.update(post, sound);
      await both.commit();
    } catch (e) { app.clear([sound.storagePath]).catch(() => {}); throw e; }
    /* an open queue would go on playing the old file, which is about to go */
    app.forget({ singleId: s.id, postId: s.postId || "", src: s.audioUrl || s.dataUrl || "" });
    app.clear(was).catch(() => {}); /* unless a reshare or a project still plays it */
    return Array.isArray(s.lyrics) && s.lyrics.length ? "Audio swapped. Check its timed lyrics still line up." : "Audio swapped. Likes and comments stay.";
  }
  /* the buttons on your own singles */
  function wire(root, find) {
    root.querySelectorAll("[data-swapsingle]").forEach(b => { b.onclick = () => {
      const s = find(b.dataset.swapsingle), i = document.createElement("input"); if (!s) return;
      i.type = "file"; i.accept = ".mp3,audio/mpeg"; i.onchange = () => { const f = i.files[0]; if (f) app.run(b, async () => app.toast(await swap(s, f, document.body))); }; i.click();
    }; });
  }
  return { swap, wire };
}
