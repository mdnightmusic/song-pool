// After `cap add`: the few lines the Android and iPhone projects need. Stops if a file isn't as expected.
import fs from "node:fs";
const edit = (p, list) => { let s = fs.readFileSync(p, "utf8"); for (const [a, b] of list) { if (!a.test(s)) throw new Error(`${p}: ${a} not found`); s = s.replace(a, b); } fs.writeFileSync(p, s); };
if (fs.existsSync("android")) edit("android/app/src/main/AndroidManifest.xml", [
  [/android:allowBackup="true"/, 'android:allowBackup="false"'], /* nobody's messages go into a cloud backup */
  [/<\/manifest>/, `    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />
</manifest>`]]);
if (fs.existsSync("ios")) {
  edit("ios/App/App/Info.plist", [[/<dict>/, `<dict>
	<key>UIBackgroundModes</key>
	<array><string>audio</string></array>
	<key>NSMicrophoneUsageDescription</key>
	<string>For calls, and for recording ideas.</string>
	<key>NSCameraUsageDescription</key>
	<string>For video calls, and for taking a photo to share.</string>
	<key>NSPhotoLibraryUsageDescription</key>
	<string>To choose photos and covers to share.</string>
	<key>ITSAppUsesNonExemptEncryption</key>
	<false/>`]]);
  edit("ios/App/App/AppDelegate.swift", [[/import Capacitor/, "import Capacitor\nimport AVFoundation"], [/(didFinishLaunchingWithOptions[^{]*\{)/, "$1\n        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default) // music carries on when the phone is locked or on silent"]]);
}
console.log("native projects ready");
