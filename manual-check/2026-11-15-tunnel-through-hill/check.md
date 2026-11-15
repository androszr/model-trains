# The hill reads as a hill with a tunnel through it, and the view never gets stuck in it

- **Card:** A tunnel through a hill on the west side of the table
- **Project:** model-trains
- **Check:** On a real screen, the west hill shows two arched tunnel mouths with darkness inside, and zooming or orbiting never puts the camera inside the hill
- **Created:** 2026-11-15T11:04:15+01:00
- **Status:** open
- **Outcome:** none
- **Checked at:** none

## Steps

1. In a terminal in the project folder, type the start command from the readme and open the address it prints in a desktop browser.
2. Look at the left-hand edge of the table: expect a green mound about four squares long sitting over the track, with a grey stone wall at its top end and at its bottom end, each with an arched opening the track runs into.
3. Press the throttle's forward button and watch the engine and wagons: expect them to run into one opening and come out of the other without poking through the grass or the stone.
4. Zoom in on one opening with the mouse wheel: expect darkness inside, not grass or sky, and the rails visible running in.
5. Hold the right mouse button and drag so the hill is in the middle of the screen, then scroll the wheel all the way in: expect the view to tilt upward as it closes in and stop above the hill, never showing the inside of the mound or the underside of the table.
6. Drag with the left mouse button to orbit all the way round the hill at that zoom: expect to stay above it the whole way.
7. Scroll all the way out: expect the view to lie as flat as it did before this change.
8. Zoom in on one of the hill's two long sides, where the mound meets the flat grass: expect a clean edge, with no thin strip flickering between two greens as you turn the view.
9. Open the same address on a phone held upright (or the browser's phone preview): expect the same hill and openings; pinch in on it with two fingers and expect the same lift above the hill, and drag with one finger to circle it without ever entering it.

## Why not automated

The suite builds the scene graph in Node and never draws a frame or receives a pointer or touch event; whether the lit mound and openings read as a tunnel through a hill, and whether the lift feels smooth under a real wheel and a real pinch, can only be seen on a real screen.
