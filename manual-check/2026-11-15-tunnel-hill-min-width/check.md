# The west-side hill and its tunnel look exactly as before

- **Card:** Require a tunnel hill to be at least 3 squares wide
- **Project:** model-trains
- **Check:** the sample hill still passes the new width rule and is drawn unchanged, with no message on the page
- **Created:** 2026-11-15T12:00:00+01:00
- **Status:** open
- **Outcome:** none
- **Checked at:** none

## Steps

1. In a terminal in the project folder, type the start command from the readme and open the address it prints in a browser.
2. Look at the left-hand edge of the table: expect the same green mound with a stone arched opening at its top and bottom ends, and the track running into each.
3. Look over the whole page: expect no sentence of text anywhere over the picture.

## Why not automated

The test suite builds the scene in Node and never draws a frame, so only a real screen can show that the picture is unchanged.
