# CueCapture on Stream Deck +

![Both Stream Deck pages, capture and playback on the left and panels and timeline on the right](preview.png)

Install the matching **Lantern Bird CueCapture** module package. In Companion's Import / Export screen, import `Page-1.companionconfig` and `Page-2.companionconfig` into two adjacent empty pages in that order. Map both to one **lanternbird-cuecapture** connection. The files offer a disabled connection called `CueCapture_SDPlus`. Enable it after configuring the OSC ports. A legacy connection named `CueCapture_V2` may belong to the older `cuecapture` module.

Rows 0 and 1 hold keys, row 2 holds taps, and row 3 holds rotary controls. The module's **Stream Deck +** preset section also offers the individual module controls. Importing the full pages adds the relative page buttons, jog-step selector and step labels, momentary pressed artwork and placeholders.

| Page               | Row   | Left to right                                                    |
| ------------------ | ----- | ---------------------------------------------------------------- |
| Capture & Playback | Keys  | Record View, Playback View, recording Pause/Resume, Record/Stop  |
|                    | Keys  | Next page, DECK, Theater, Fullscreen                             |
|                    | Touch | Jog increment, Cue at playhead, Mix, MAIN mute                   |
|                    | Dials | Active deck jog, previous/next cue, mix opacity, MAIN volume     |
| Panels & Timeline  | Keys  | Cuelist, Timeline, Files, Follow Console                         |
|                    | Keys  | Next page (back to Page 1), DECK, Scene List, Current Cue        |
|                    | Touch | Jog increment, maximum zoom / fit, Timeline Pan label, MAIN mute |
|                    | Dials | Active deck jog, timeline zoom, timeline pan, MAIN volume        |

Both navigation keys show **NEXT PAGE** above the current page number. Blue panel icons mean visible and gold means hidden. Scene List toggles the **Cues** checkbox, with blue for checked and gold for unchecked. Enable **Pause-capable recording** in CueCapture to use the Pause key. During a recording, press **PAUSE** to pause capture. The key is blue by default and shows gold **RESUME** only while the recording is paused. The Record key pulses red with a white stop symbol during capture and shows steady gold pause bars labeled **PAUSED** while the recording is paused. The CUE touch segment shows the active deck’s playhead cue from its chapter title. Tap CUE or press its knob to seek to the end of the displayed numbered cue (start plus fade time). Turn the knob below it to step through cues. The Mix touch control displays the active deck’s opacity from 0% to 100%. Tap it to toggle Mix Mode or turn the knob below it to adjust opacity. Both rightmost touch segments display the MAIN fader percentage from CueCapture (100% is unity gain) and toggle mute when tapped. The speaker is green when audible and the key turns red when muted. The left touch segment shows the selected increment above the jog icon and the active deck’s playhead timecode (HH:MM:SS:FF) below it. Tap to cycle through **FRAME** (a fixed 0.03-second jog), **SEC** (1 second), and **COARSE** (5 seconds). Each page remembers its own selection. On Page 2, tap the Zoom touch button or press the knob below it to alternate between maximum timeline magnification (100×) and fitting the whole file. Both controls share the toggle. The touch label shows what the next press will do. Turn the knob to adjust zoom incrementally.

**Current Cue** moves the active deck to the start of the cue most recently fired by the console. It sends `/cuecapture/{id}/playback/deck/active/cue/current` directly over OSC and works with Follow Console on or off. The deck stays in place if there is no current console cue or no matching cue in the recording.
