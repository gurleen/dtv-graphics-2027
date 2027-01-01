---
name: DTV Controller
description: The DragonsTV operator console, a vision mixer rendered in software.
colors:
  booth-charcoal: "#1c1e22"
  panel-graphite: "#24272c"
  panel-raised: "#2c3036"
  seam-grey: "#3a3e45"
  seam-grey-strong: "#50555d"
  console-white: "#e3e5e8"
  muted-grey: "#8b9098"
  faint-grey: "#6b7078"
  focus-steel-blue: "#5b7bb5"
  selected-slate: "#2e3440"
  program-red: "#d23c3c"
  on-program-white: "#ffffff"
  preview-green: "#2fa84f"
  standby-amber: "#e0b44c"
  diff-add-green: "#59c27a"
  diff-remove-red: "#d06a6a"
  monitor-black: "#000000"
typography:
  display:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "22px"
    fontWeight: 500
  title:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
  body:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.35
  body-small:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
  label:
    fontFamily: "IBM Plex Sans, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    letterSpacing: "0.08em"
  label-mono:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: "16px"
rounded:
  control: "3px"
spacing:
  space-1: "2px"
  space-2: "4px"
  space-3: "6px"
  space-4: "8px"
  space-5: "12px"
  space-6: "16px"
components:
  button:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.console-white}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "26px"
  button-pressed:
    backgroundColor: "{colors.selected-slate}"
  button-primary:
    backgroundColor: "color-mix(in srgb, #5b7bb5 35%, #2c3036)"
    textColor: "{colors.console-white}"
    rounded: "{rounded.control}"
    height: "26px"
  button-take:
    backgroundColor: "color-mix(in srgb, #d23c3c 30%, #2c3036)"
    textColor: "{colors.console-white}"
    rounded: "{rounded.control}"
    height: "34px"
  free-button-on-air:
    backgroundColor: "color-mix(in srgb, #d23c3c 14%, #2c3036)"
    textColor: "{colors.console-white}"
    rounded: "{rounded.control}"
  input:
    backgroundColor: "{colors.booth-charcoal}"
    textColor: "{colors.console-white}"
    rounded: "{rounded.control}"
    padding: "0 8px"
    height: "26px"
  chip:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.console-white}"
    rounded: "{rounded.control}"
    padding: "0 8px"
    height: "26px"
  tag-program:
    backgroundColor: "{colors.program-red}"
    textColor: "{colors.on-program-white}"
    rounded: "{rounded.control}"
    padding: "0 4px"
  tag-preview:
    backgroundColor: "{colors.preview-green}"
    textColor: "{colors.booth-charcoal}"
    rounded: "{rounded.control}"
    padding: "0 4px"
  cue-row-selected:
    backgroundColor: "{colors.selected-slate}"
    height: "30px"
  nav-link-current:
    backgroundColor: "{colors.selected-slate}"
    textColor: "{colors.console-white}"
    rounded: "{rounded.control}"
    padding: "2px 8px"
---

# Design System: DTV Controller

## Overview

**Creative North Star: "The Vision Mixer"**

The controller is a hardware switcher rendered in software. On a vision mixer, red means program and green means
preview, and every operator who has sat at one reads those colours before reading a word. This console borrows that
grammar and nothing else: the panels are charcoal and graphite, the type is small and even, and colour is held back
for the few things that touch air. A new student should be able to glance at the screen during a timeout and know
what is live, what is next, and what is still on its way to the server.

The look is dense and quiet. Rows are 26 to 30 pixels, text is 13 pixels, and the whole show fits a 1440 x 900 laptop
without scrolling the page. Controls are terse and bordered, like keys on a desk. State shows as a border, a tint or a
tally colour, never as movement or a change in size. The one motion in the system is functional: a pending command
pulses amber until the server answers, and Clear All fills red while its hold counts down.

Video is the brightest thing on screen. Monitors sit on pure black inside a tally-coloured frame, so the operator's eye
goes to the picture and the frame says which bus it is.

**Key Characteristics:**

- Dark, flat, tonal: three surface steps separated by 1px borders.
- Tally colour is semantic: red is program, green is preview, amber is pending, locked or a warning.
- Terse hardware controls: 3px corners, 26px rows, a bordered default state.
- IBM Plex Sans for words, IBM Plex Mono for numbers, indexes, keys and tags.
- Keyboard first: every key is printed in a `kbd` cap beside the control it fires.

## Colors

A near-neutral charcoal console with three tally colours that mean exactly what they mean on a broadcast desk.

### Primary

- **Program Red** (`program-red`): on air. Program monitor frames, PGM tags, the index of a cue on program, the
  free-panel button while its graphic is up, the Take button, and the fill of the Clear All hold. Also the border of a
  danger button.
- **Preview Green** (`preview-green`): cued to this operator's preview. Preview monitor frames, PVW tags, the index of a
  cue in preview, a selected chip toggle, a listbox option already chosen, the drop indicator when reordering.

### Secondary

- **Focus Steel Blue** (`focus-steel-blue`): keyboard focus rings (2px), the selected rundown row's border, and the
  tint of a primary (non-air) button. It is the console's "this one" colour and never means air.
- **Standby Amber** (`standby-amber`): something needs attention but is not live. Pending commands, field locks, the
  reconnecting badge, warnings and problems, an overridden or BONUS tag, possession, an active toggle.

### Tertiary

- **Diff Add Green** (`diff-add-green`) and **Diff Remove Red** (`diff-remove-red`): roster-import and conflict diffs
  only. Softer than the tallies so a diff never reads as on-air.

### Neutral

- **Booth Charcoal** (`booth-charcoal`): the page background, the inside of text fields, and text on a green or
  amber fill.
- **On-Program White** (`on-program-white`): text on a program-red fill. Tally fills carry white on red and charcoal
  on green and amber (`--on-pgm`, `--on-pvw`, `--on-warn`), each at least 4.5:1.
- **Panel Graphite** (`panel-graphite`): panels, the top bar, modals.
- **Panel Raised** (`panel-raised`): buttons, chips, popovers and anything that sits on a panel.
- **Selected Slate** (`selected-slate`): the current nav link, the selected row, a pressed button, a focused option.
- **Seam Grey** (`seam-grey`) and **Seam Grey Strong** (`seam-grey-strong`): 1px borders; strong for controls and
  floating surfaces, regular for panel edges and row dividers.
- **Console White** (`console-white`), **Muted Grey** (`muted-grey`), **Faint Grey** (`faint-grey`): text, section
  labels and hints, and idle indexes or drag handles.
- **Monitor Black** (`monitor-black`): behind video only.

### Named Rules

**The Tally Rule.** Red and green mean program and preview and nothing else. A new error state, a delete button or a
success toast does not borrow them; errors and warnings are amber, destructive actions take a red border only when
they change air.

**The Air Earns Colour Rule.** A control is neutral at rest. Only the control whose action changes air (Take, Clear
All, a free-panel button that is up) carries tally colour, so the coloured thing on screen is the thing to be careful
with.

**The Tokens Only Rule.** Pages style themselves with the variables in `src/app/tokens.css` and `color-mix()` of them.
A new hex value in a page stylesheet is a token that has not been added yet.

## Typography

**Body Font:** IBM Plex Sans (with system-ui)
**Label/Mono Font:** IBM Plex Mono (with ui-monospace)

**Character:** Plex is an engineering face: even, legible at 11 pixels and unfussy. Sans carries names and labels;
Mono carries anything an operator compares at a glance (scores, clocks, cue indexes, layer names, tags, key caps),
so the columns line up.

### Hierarchy

- **Display** (Mono 500, 22px): the score and the game clock in the score bar. The largest type in the console.
- **Title** (Sans 400, 16px): dialog headings and the operator-name field.
- **Body** (Sans 400, 13px, line-height 1.35): everything by default: rows, fields, buttons.
- **Body Small** (Sans 400, 12px): small buttons, badges, secondary columns.
- **Label** (Sans 500, 11px, 0.08em tracking, uppercase, muted): panel section headings (`h2`).
- **Label Mono** (Mono 500, 11px, 16px line): PGM/PVW tags, layer names (uppercase), key caps, field labels' numbers.

### Named Rules

**The Numbers Are Mono Rule.** A number an operator reads live (score, clock, jersey, cue index, period) is set in
Plex Mono so it never shifts width as it changes.

## Layout

The app is a fixed-height grid: a 40px top bar over one page that never scrolls as a whole. Panels scroll inside
themselves. The booth runs laptops, so 1440 x 900 is the design size; there are no mobile breakpoints.

- **Show page:** five columns, the free panel, on-air layers and inspector stacked on the left, the rundown in the
  middle, a 460px rail of monitors on the right, and a 56px score bar across the foot. 8px gutters between columns
  are draggable splitters that show a line on hover, focus or drag.
- **Data page:** team list, a workspace, and a record panel.
- **Out of Town page:** a row per game with its stream at 128 x 72, beside the same monitor rail. A hidden game's stream
  dims and keeps playing. The featured game's button is amber, and its row stays where it is.
- **Scorebug and wrestling pages:** controls on the left, the working area in the middle, the same 460px monitor rail
  on the right, with the free panel under program.
- **Rhythm:** a 2-4-6-8-12-16 spacing scale. 8px is the default gap and panel padding; 12px separates groups; 16px
  pads dialogs.
- **Rows:** 26px for controls (`--row`), 30px for rundown and layer rows.

**The Nothing Moves Rule.** Space for transient states is reserved: the problem strip under the program monitor
always occupies its 34px, so a warning never shifts a monitor or a button the operator is about to press.

## Elevation & Depth

Flat. Depth is three tonal steps (charcoal page, graphite panel, raised control) and 1px seam borders. Nothing at rest
casts a shadow. Only surfaces that float over the page (modals and popovers) take the one shadow, over a 55% black
scrim for modals.

### Shadow Vocabulary

- **Float** (`box-shadow: 0 8px 32px rgb(0 0 0 / 50%)`): modals and popovers only.

### Named Rules

**The Flat Desk Rule.** Panels, cards, rows and buttons never take a shadow. If something needs to stand out, raise
it a tonal step or give it a border.

## Shapes

One radius, 3px, on every control, panel, tag, monitor and modal. Corners read as machined, not soft. Borders are
1px; a tally or on-air state thickens a border to 2px (monitors, an on-air free-panel button). Timeout pips are the
only circles.

## Components

Terse hardware controls; colour only on what touches air.

### Buttons

- **Shape:** 3px corners, 26px tall (22px small, 34px for Take), 1px strong-seam border, raised-panel fill.
- **Default:** console-white text on the raised panel. Hover lightens the border to faint grey; pressed fills with
  selected slate; disabled drops to 40% opacity.
- **Primary:** steel-blue border with a 35% steel-blue tint. For the main non-air action in a dialog.
- **Take:** program-red border, 30% red tint, uppercase 600 with 0.06em tracking. The one loud button.
- **Danger:** program-red border only.
- **Hold (Clear All):** a red fill sweeps left to right over 600ms while the key or button is held; release early and
  it resets.
- **Toggle:** amber border and text while on.
- **Focus:** 2px steel-blue outline, 1px offset.

### Chips

- **Operator chip:** a 26px bordered chip with 3px corners in the top bar; its border turns preview green while that
  operator has something in preview.
- **Chip toggle:** Mono 12px, muted text; selected turns the border green and the text white, with an order number in
  green.

### Cards / Containers

- **Panels:** graphite on charcoal, 3px corners, 8px padding, an uppercase muted label as header.
- **Groups:** a bordered fieldset with an 11px muted legend.
- **Modals:** 420px (760px wide), graphite, strong-seam border, the float shadow over a scrim.

### Inputs / Fields

- **Style:** 26px, charcoal fill (one step below the panel, so fields read as recessed), strong-seam border, 3px
  corners. Label above in 11px muted.
- **Focus:** 2px steel-blue outline inset by 1px.
- **Locks:** an amber lock mark beside a field a person edited by hand, with who and when.

### Navigation

- **Top bar:** 40px graphite strip with a bottom seam. Nav links are muted text; the current one sits on selected
  slate in console white. The reconnecting badge is amber on a 15% amber tint.

### Rundown row (signature)

A 30px grid row: drag handle, Mono index, label, tags, remove. The index carries the tally (red on program, green in
preview, faint otherwise). Selection is a steel-blue border on selected slate; the remove control fades to 40% until
the row is hovered or selected.

### Monitor (signature)

A 16:9 black frame with a 2px border: red for program, green for preview, seam grey for another operator. Problems
appear in an amber line on a scrim along the bottom edge, never over the middle of the picture.

### Pending state (signature)

Any command on its way to the server gets a 1px dashed amber outline and a 1s opacity pulse until it is answered or
fails.

## Do's and Don'ts

### Do:

- **Do** use program red and preview green only for program and preview.
- **Do** put tally colour on the index, tag, border or frame of an item, not on its whole fill; a full red fill is for
  Take and the Clear All hold.
- **Do** set live numbers in IBM Plex Mono.
- **Do** print the key for any keyboard action in a `kbd` cap beside its control.
- **Do** reserve the space for a transient warning so nothing the operator is aiming at moves.
- **Do** add a token to `tokens.css` before using a new colour or size.

### Don't:

- **Don't** use red or green for errors, success, deletion or decoration; use amber for attention.
- **Don't** add shadows to panels, rows or buttons.
- **Don't** animate state changes beyond the pending pulse and the hold fill; the console stays still so changes on
  air are the only motion an operator watches.
- **Don't** round corners past 3px or introduce pill shapes.
- **Don't** design for widths below 1440 x 900 or add mobile layouts; the booth runs laptops.
