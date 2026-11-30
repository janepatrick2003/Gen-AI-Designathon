# BackOnTrack product walkthrough

A 6½-minute narrated demo of the full BackOnTrack workflow, recorded from the running application.

<a href="BackOnTrack_Demo.mp4"><img src="poster.jpg" alt="Watch the BackOnTrack product walkthrough" width="100%" /></a>

**[▶ Watch the video (MP4, 1440×900, 6:30)](BackOnTrack_Demo.mp4)** · [Subtitles (.srt)](BackOnTrack_Demo.srt)

> GitHub may not play large videos inline. If the player doesn't load, use **View raw** or download the file.

## Chapters

| Time | Chapter | What you'll see |
|---|---|---|
| 0:00 | Introduction | Title card and what the demo covers |
| 0:17 | Landing page | Product overview, workflow and air and rail coverage |
| 0:38 | 01 · Live feed and simulator | A crosswind microburst injected at Denver; the detection, impact and recovery agents stream their work live |
| 1:56 | 02 · Impacted operations | Affected flights and trains, travelers with connection risk, and crew duty-time exposure |
| 2:27 | 03 · Recovery options | Three AI-generated plans compared on cost, delay, connections, crew legality and cascade risk; the recommended plan is selected |
| 3:00 | 04 · Approval and traveler alerts | Pre-dispatch checklist, controller sign-off, the once-only notification log, and a follow-up voice call that rebooks the traveler from their spoken reply |
| 4:25 | 05 · Voice rebooking desk | A request made in Spanish is understood, rebooked and answered in Spanish |
| 5:08 | 06 · Vision queue desk | A live camera frame is analysed for headcount, queue density and wait time, with a passenger reroute directive |
| 5:49 | 07 · Work orders | A maintenance ticket with repair window and parts kit is created, then moved through In Progress to Completed |
| 6:14 | Wrap-up | Summary of capabilities |

## How it was recorded

Every agent result in the video is real output from the application's Azure OpenAI deployment, produced live during the recording. Nothing on screen is mocked, except for the items below.

- **Camera feed.** The recording machine had no webcam, so the vision desk receives a simulated camera feed: an animated illustration of a busy gate queue ([`scripts/gen_crowd.mjs`](scripts/gen_crowd.mjs)). The vision model's analysis of that feed is real.
- **Traveler contacts.** Every traveler in the scenario is a simulated roster contact, so no real SMS, email or push messages were sent. The follow-up call used a fictional number and ran in the browser's text-to-speech and speech-to-text mode.
- **Fast-forward.** The roughly 20-second wait while the disruption pipeline runs is sped up and labelled **Fast-forward · AI agents working** on screen. Everything else plays in real time.
- **Narration.** The voice-over uses the built-in Windows text-to-speech voice (Microsoft Zira). Captions on screen match the narration, and the same text is in the `.srt` file.
- **Post-production.** One caption was reworded after recording to describe the run accurately. The call dialer's pre-filled phone number is blurred for about four seconds.

## Re-recording the demo

The scripts in [`scripts/`](scripts/) drive the app in Microsoft Edge with Playwright, capture frames over the Chrome DevTools Protocol, and assemble the MP4 with ffmpeg.

| File | Purpose |
|---|---|
| `narration.json` | The narration script, one line per scene |
| `tts.ps1` | Generates a WAV clip per line with Windows text-to-speech and records each clip's duration |
| `gen_crowd.mjs` | Renders the simulated camera feed to `crowd.y4m` |
| `record.mjs` | Runs the storyboard: captions, a visible cursor, chapter labels and title cards are drawn over the page, and the agents run for real |
| `build.mjs` | Builds the MP4 from the captured frames using their real timings, fast-forwards the agent waits, places each narration clip at its timestamp, and writes the `.srt` |
| `pill.mjs`, `poster.mjs` | Optional: a replacement caption image, and the poster image above |

Requirements: Windows (for the TTS voice), Microsoft Edge, Node.js 20+, and BackOnTrack running locally.

> **Run the demo against a backend with telephony disabled.** Leave the `TWILIO_*` settings empty in that backend's `.env` so the recording can't send real messages or place real calls. Also close any other browser tab connected to the same backend: agent results are broadcast to every connected client.

```bash
cd demo/scripts
npm install
npm run tts        # narration clips -> audio/
npm run crowd      # simulated camera feed -> crowd.y4m
DEMO_URL=http://127.0.0.1:3000/ npm run record   # ~7 minutes; frames/ and timeline.json
BLUR_WINDOWS="" npm run build                    # BackOnTrack_Demo.mp4 and .srt
```

`build.mjs` options:

- `CRF` sets video quality. The default is 18; the published file uses 21.
- `BLUR_WINDOWS` lists comma-separated `start-end` seconds for the phone-field blur. Those windows were measured for the published take, so after re-recording, set it to `""` or re-measure.
