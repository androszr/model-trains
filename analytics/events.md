# Analytics events — model-trains

- **App id:** model-trains
- **Wrapper:** src/analytics.ts
- **Key:** VITE_POSTHOG_KEY (build time; empty = off)
- **Platforms:** web

Every event goes through `track()` in the wrapper, which adds `app`, `app_version`, `platform` (`web`),
`build` (`debug` | `release`) and an anonymous `distinct_id` (a random UUID in localStorage
`model-trains:analytics-id`). Nothing is sent without a key, in tests, or when localStorage
`model-trains:analytics-opt-out` is `'1'`. Properties are enums, counts, booleans and short codes only:
never a station name, a note's text, an error message, a URL or a position. Refusal `reason` codes come
from `src/edit/noteCodes.ts`; a code, once live, is never renamed. The contract is
`.claude/skills/analytics/SKILL.md`.

## Events

| Event | When it fires | Properties | Question it answers | Status |
|---|---|---|---|---|
| `app_opened` | The page started the scene for the first time (`main.ts`) | `has_saved_layout`, `layout_kind` (`saved` \| `none` \| `ignored`), `screen_form` (`wide` \| `two_rows` \| `upright` \| `side`), `touch` (the pointer is a finger) | How many visits, and how many come back to a layout they built? Is the game opened on small screens, and can they play there? | live |
| `drive_more_opened` | More was opened while driving, on a phone (`main.ts`) | `screen_form` (`upright` \| `side`) | Are Railways, Table, Day and Sound rightly behind More? | live |
| `app_start_failed` | The page could not start: no canvas, an invalid first layout, or WebGL unavailable | `reason` (`no_canvas` \| `invalid_layout` \| `webgl_unavailable`), `issue_codes?` | How many visitors never see the game, and why? | live |
| `layout_loaded` | The open railway was read at start-up | `kind` (`saved` \| `none` \| `ignored`), `reason` (`unreadable` \| `newer` \| `invalid` = opened in building mode \| null) | How often can a kept railway not be opened as it is? | live |
| `layout_saved` | A change to a railway was saved in the browser (at most once a minute; before 2026-12-24: Done editing saved it) | `piece_count`, `sound` | Do players keep their railways, and how big do they get? | live |
| `layout_save_failed` | A change could not be saved (at most once a minute per reason) | `reason` (`storage` \| `full` \| `blocked`) | How often does saving go wrong for real people? | live |
| `shipped_layout_restored` | The ready-made railway was opened; nothing is deleted (before 2026-12-24 the saved copy was thrown away) | — | How often do players look at the ready-made railway? | retired |
| `own_railway_opened` | "My railway" was pressed | — | Do players go back to their own railway? | retired |
| `old_save_copied` | The earlier game's save was copied into the railway record | `sound` | Do returning players keep their railway? | live |
| `layouts_list_opened` | The My railways screen was opened | `slot_count`, `from` (`drive` \| `build` \| `new_full`) | Is the list of railways found? | live |
| `saved_layout_picked` | A card on My railways was put on the table (not the one already there) | `kind` (`shipped` \| `saved`), `slot_count`, `restored` (the last-ride button) | Do players switch between railways? | live |
| `last_ride_restored` | "Go back to my last ride" was pressed | — | Is the earlier copy used? | live |
| `saved_layout_start_failed` | A kept railway would not start and the page reloaded onto the ready-made one | — | Does opening a kept railway ever crash? | live |
| `session_hidden` | The page was hidden or closed | `seconds_visible` | How long is a visit? | live |
| `editor_opened` | The building screen opened: "Build my railway", a new railway or the B key, or (since 2026-12-24) a half-built railway opened in it at start-up or by "My railway" | — | How many visits build anything? | live |
| `editor_closed` | DRIVE (or B) left the building screen | `changed`, `piece_count`, `station_count` | Do editor sessions end in a changed layout? | live |
| `editor_close_refused` | DRIVE (or B) was refused on a table with no track (before 2026-12-25: because of any problem) | `issue_codes`, `startable` | How often do players press DRIVE before laying track? | live |
| `drive_pressed` | DRIVE (or B) took the player to the train | `shape` (`loop` \| `line`), `left_out_stations`, `had_problems` | Do children get to a moving train with a messy drawing, and how often are stations left out? | live |
| `editor_tool_selected` | A different editor tool was chosen | `tool`, `previous_tool` | Which tools are used, and in what order? | live |
| `editor_layer_switched` | The Track / Road switch changed layer | `layer` (`track` \| `road`) | Is the road layer found and used? | live |
| `track_painted` | A Paint stroke on the Track layer was committed | `cells`, `refused_cells`, `steadied` (boolean: reading the sweep as a whole changed the squares) | Is painting track the main way people build? | live |
| `road_painted` | A Paint stroke on the Road layer was committed | `cells`, `refused_cells` | Do people build roads? | live |
| `track_erased` | A Rub out (Erase) stroke was committed that took something other than road alone | `cells`, `refused_cells` | How much building is undone by erasing? | live |
| `road_erased` | A Rub out (Erase) stroke was committed that took road and no track | `cells`, `refused_cells` | How much road is erased? | live |
| `stroke_cancelled` | A Paint, Erase, Bulldoze, Slope or Scenery drag was thrown away (second finger, Escape) | `tool`, `layer` | Are drags abandoned often (a sign the gesture is hard)? | live |
| `area_bulldozed` | A Bulldoze box cleared something | `pieces`, `scenery`, `stations` | Is Bulldoze used for big clear-outs or small fixes? | live |
| `track_sloped` | A Slope drag on track changed heights | `mode` (`raise` \| `lower`), `refused_cells` | Are slopes and bridges used? | live |
| `road_sloped` | A Slope drag on road changed heights | `mode` (`raise` \| `lower`), `refused_cells` | Are road bridges used? | live |
| `scenery_brushed` | A Scenery brush stroke planted or removed scenery | `mode` (`tree` \| `building` \| `erase`), `size`, `planted`, `removed`, `refused_cells` | Do people decorate their layouts? | live |
| `hill_moved` | A hill drag moved the hill | — | Is the hill handle found? | live |
| `hill_resized` | A hill drag changed the hill's size | — | Is resizing the hill found? | live |
| `hill_height_changed` | A run of hill height changes began (slider or keys) | `height` | Is the height control used? | live |
| `tile_tool_applied` | A tap tool (Straight, Curve, Tree, Building, Turn, Remove) changed a square | `tool`, `layer` | Are the tap tools still used next to Paint? | live |
| `station_placed` | A Station click built a new station | — | Do people add stations? | live |
| `station_removed` | "Take away" or a Rub out stroke took a station away | — | How often are stations removed? | live |
| `station_moved` | A picked station was moved | `method` (`drag` \| `tap`) | Which way of moving a station do people use? | live |
| `station_flipped` | "Other side" turned a station round | — | Is Flip side used? | live |
| `platform_length_changed` | Shorter or Longer changed a platform | `delta` (-1 \| 1) | Do people tune platform lengths? | live |
| `station_renamed` | Rename gave a station a new name | `name_length` | Do people name their stations? | live |
| `board_cleared` | Clear board emptied the table | `cols`, `rows` | Do people start from scratch, and on what size table? | live |
| `board_resized` | Resize table changed the table's size | `cols`, `rows` | Which table sizes do people want? | live |
| `edit_undone` | Undo took a step back | — | How often do edits need undoing? | live |
| `edit_redone` | Redo replayed a step | — | Is Redo used? | live |
| `edit_refused` | An edit was refused with a note (a tap, a stroke, a slope, a box or a station action) | `tool`, `reason` (code from `src/edit/noteCodes.ts`) | Which editor rules trip people up most? | live |
| `two_way_junction_laid` | A committed Paint stroke made a square-on junction, or a click or drag finished an old one | `two_way` (false = no room, it stayed one-way), `upgrade` (an existing one-way junction was widened), `room` (`none` \| `shorter` \| `moved`: what a platform gave up), `reason` (`none` \| `platform` \| `building` \| `road` \| `hill` \| `edge` \| `track` \| `raised`: what keeps it one-way), `how` (`drawn` \| `click` \| `curve`) | What share of square-on junctions are two-way, and what is in the way of the rest? | live |
| `trees_replaced` | A committed build took trees away | `trees` (count), `source` (`stroke` \| `tap`), `layer` (`track` \| `road`) | How often does building take trees away, and is it undone? | live |
| `edit_hover_previewed` | A hover preview was drawn for a tool (at most once per tool per five minutes) | `tool`, `mark` (`act` \| `refused` \| `idle`) | Is the hover preview seen, and does it cut refused clicks? | live |
| `loop_closed` | A released Paint stroke on the Track layer made a new loop | `joined_squares` (squares the kind rules added), `jogs_straightened`, `steadied` (as on `track_painted`) | Do children close their first loop, and how much do the kind rules help? | live |
| `loop_nearly_shown` | "Nearly! Join the two ends." was shown after a stroke | `loose_ends` (count) | Is joining still too hard? | live |
| `track_replaced_scenery` | A committed Paint stroke took away trees or buildings | `count` | How often does drawing replace scenery? | live |
| `throttle_changed` | A driving bar button or its key was pressed (at most once a minute per action) | `action` (`go` \| `stop` \| `back` \| `notch-up` \| `notch-down`; before 2026-12-25 `reverse` for Back) | Do people drive the train? | live |
| `whistle_blown` | The whistle was pressed (at most once a minute per source) | `source` (`pointer` \| `key`) | Is the whistle found? | live |
| `sound_muted_toggled` | Mute was toggled | `muted` | Is the sound wanted? | live |
| `tunnel_echo_heard` | The engine entered the tunnel with the sound on and unmuted, so its echo started (at most once a minute) | — | Do players hear the tunnel echo, or is the tunnel run with the sound off? | live |
| `train_kind_selected` | Freight or Passenger was chosen | `kind` (`freight` \| `passenger`) | Which game do people play? | retired |
| `wagon_count_changed` | The train's length changed | `next`, `change` (`add-wagon` \| `remove-wagon`) | Do people change the train's length? | retired |
| `wagon_change_refused` | − / + was pressed while the train was moving | `reason` (`moving`) | Is the stopped-only rule confusing? | retired |
| `turnout_switched` | A tap on a turnout's pad flipped it | — | Are turnouts found and used while driving? | live |
| `turnout_switch_refused` | A turnout tap was refused because the train stands on it | `reason` (`occupied`) | Is the occupied rule hit often? | live |
| `station_stop_scored` | A stop beside a platform was scored | `grade`, `points` | Do people play the stopping game, and how well? | retired |
| `goods_delivered` | A goods job was delivered | `on_time`, `units` | Is the freight job played to completion? | retired |
| `wish_card_shown` | The card while driving changed to a kind not yet sent this visit | `kind` (`pick_up` \| `loading` \| `take` \| `unloading` \| `build_station` \| `drive_to` \| `arrived`) | Does the card tell children what to do? | retired |
| `wish_shown` | The card gets a new wish or a build line: at start-up, after DRIVE, and after "Delivered!" | `kind` (`ride` \| `journey` \| `build`; before 2026-12-25 `deliver` \| `build_station` \| `main_line` \| `longer_track` \| `build_own`), `load` (`people` \| `crates` \| `milk` \| `timber` \| `sacks` \| `visitor` \| `none`), `stations` (count), `reason` (`no_track` \| `no_station` \| `side_line` \| `short_line` \| `none`), `railway` (`ready` \| `own`) | What are players asked to do, and where are they left with only a "build something" line? | live |
| `wish_offered` | A new offer of wishes is shown (not one kept over building) | `choices` (1 or 2), `loads` (list of `people` \| `goods` \| `ride` \| `visitor`) | Do players choose between the two wishes, or just press GO? | live |
| `wish_picked` | The train first sets off for the chosen wish | `load` (`people` \| `goods` \| `ride` \| `visitor`), `choice` (`first` \| `second`), `switched`, `choices` (1 or 2) | How often is the second card taken? Near zero means the choice is not noticed. | live |
| `wish_delivered` | A wish counted (the rides plan's "wish_done"): the ride went round, or the people or crates arrived | `kind` (`ride` \| `journey`), `load` (`people` \| `crates` \| `milk` \| `timber` \| `sacks` \| `visitor`), `railway` (`ready` \| `own`), `seconds` (from the first movement with the load aboard), `used_back`, `near_flag`, `view_widened` (boolean: a station was held into the view during this wish), `station_faded` (boolean: a station turned see-through during this wish), `paced` (boolean: the leg used the hurrying speeds) | Do players finish wishes on railways they built, and how long does it take? How often must the game step back or fade a station for that? | live |
| `build_asked` | The game asks for something to be built, on the card or in the cheer (once per thing per app) | `thing` (`station2` \| `station3` \| `crossing` \| `trees` \| `bridge`), `deliveries` (on this railway) | Does asking a child to build after two deliveries make them build again? | live |
| `build_answered` | A railway of the player's own is opened or driven with one of those things built for the first time | `thing` (as `build_asked`), `was_asked` (boolean), `deliveries` | Do players build what was asked? | live |
| `wish_overshot` | The train first ran past the flag (once per wish) | `railway` (`ready` \| `own`) | Is the stop rule still too hard? | live |
| `wish_change_explained` | Building changed what is asked and the card says why (not when "Welcome back!" takes its place) | `reason` (`new_station` \| `station_gone` \| `moved`), `railway` (`ready` \| `own`) | How often does building change a child's wish, so that it has to be explained? | live |
| `delivery_cheered` | A wish was finished and the cheer began | `stars` (1-3), `by_flag`, `quick`, `seconds` (from the first movement, whole), `first_ride`, `own_railway`, `house_shown`, `stop` (`by_flag` \| `near` \| `short` \| `past`: where the engine came to rest, the way it was going; since 2026-12-26) | Does the cheer make a child carry on, how many stars do they usually earn, and do they learn to stop by the flag? | live |
| `town_grew` | A delivery raised a station's town count, up to ten (once per delivery) | `step` (1 to 10), `waiting` (no room for it yet), `railway` (`own` \| `ready_made`) | Do players bring enough deliveries to see their towns grow past the first houses? | live |
| `cheer_followed` | The first GO or Build press after a cheer | `next` (`go` \| `build`), `seconds_after` (whole) | Does a child carry on after a cheer? | live |
| `prize_opened` | A star prize's message was first shown | `prize` (the prize id, e.g. `table-1`, `engine-blue`), `stars` | Do players reach prizes? | live |
| `prize_closed` | A prize's banner went away | `prize` (the prize id, as in `prize_opened`), `how` (`hooray` \| `go` \| `build` \| `time`) | Do players play on after a prize? | live |
| `prize_shelf_opened` | "My prizes" was opened from the Next prize bar | `stars` | Does anybody find the shelf? | live |
| `screen_refused` | A press on Railways or the stars piece while the train moved, which opens nothing and says "Press STOP first." (at most once a minute for each) | `screen` (`railways` \| `prizes`) | How often does a player reach for a screen while the train runs? | live |
| `colour_chosen` | A colour was picked in "My prizes" | `part` (`engine` \| `wagons`), `prize` (the prize id or `default`) | Do players care which colour their train is? | live |
| `idea_earned` | A driven idea's sticker was awarded, once per idea | `idea` (`loop` \| `two_stations` \| `three_stations` \| `side_line` \| `level_crossing` \| `bridge` \| `night_ride` \| `windmill`), `earned_count` (1 to 8) | Do players try the ideas, and which ones stall them? | live |
| `ideas_opened` | The Ideas card was opened | `earned_count` (0 to 8) | Do players who look at the ideas go on to earn them? | live |
| `idea_skipped` | "Another idea" passed one over | `idea` (the code of the idea passed over) | Do players ask for a different idea, and which one do they skip? | live |
| `side_line_sign_shown` | "Put me on the main line." was first shown over a station (once per app start) | `stations` (count) | How often is a station built where the train never passes it? | live |
| `passengers_boarded` | Passengers boarded at the timetable's station | `on_time` | Is the timetable played, and kept? | retired |
| `view_reset` | Whole table ran | `source` (`button` \| `key` \| `double_click`) | Do people get lost and reset the view? | live |
| `desk_viewed` | Look at desk ran (button or key) | — | Is the room found? | retired |
| `follow_train_toggled` | Follow train was turned on or off | `following`, `source` (`button` \| `key`) | Is following the train popular? | live |
| `time_of_day_changed` | The Day / Night button was pressed | `time_of_day` (`day` \| `night`) | Is night mode used? | live |
| `day_cycle_toggled` | The day cycle was started or stopped | `running` | Is the running day cycle used? | retired |
| `frame_rate_sampled` | Every ~60 visible seconds of frames | `fps_avg`, `fps_p10` (frames with at most 1 s between them), `stutters` (waits over 50 ms, stops over 1 s included), `longest_ms` (the longest wait, stops included; a hidden tab's gap is never counted, a computer asleep with the tab still shown may be) | Is the game smooth on real devices, and do players still meet short stops the average hides? | live |
| `app_error_raised` | An uncaught error or unhandled rejection reached the page (at most once a minute per code) | `kind` (`error` \| `unhandled_rejection`), `message_code` (the error's constructor name only) | Does the game crash for real people? | live |
| `new_railway_started` | "New railway" or "Build my railway" opened a new small table | `from` (`entry` \| `more`), `own_count`, `reused_bare` | Do players get from an empty table to a driving railway with only the row's tools? | live |
| `railway_replaced` | With six railways, one was replaced after the final Yes | `piece_count` (of the one replaced) | How often is a railway given up to start another? | live |
| `draw_hint_shown` | The drawn hand was shown on a table with no track | — | How many building visits start from an empty table? | live |
| `welcome_back_shown` | "Welcome back!" first reaches the screen, on the first opening of a later day (at most once a page) | `days_away`, `own`, `has_station` | Do children come back on a later day? | live |
| `visitor_offered` | The visitor's wish is first on the card (at most once a page) | `visitor` (`elephant` \| `pumpkin` \| `rocket`) | Is the visitor seen by those who come back? | live |
| `visitor_delivered` | The stop that brings the day's visitor | `visitor`, `stars` | Do they bring the visitor? | live |
| `analytics_opted_out` | A future in-game switch turned analytics off | — | How many people opt out? (No switch yet: opt-out is the localStorage flag.) | planned |

### Planned (from backlog plans)

| Event | When it fires | Properties | Question it answers | Status |
|---|---|---|---|---|
| `gesture_hint_faded` | The first view gesture hid the gesture hint (fade-gesture-hint) | `trigger` (`drag` \| `rotate` \| `zoom` \| `reset`), `ms_since_shown`, `after_toggle` | How soon do players move the view? | planned |
| `gesture_hint_toggled` | The "?" button showed or hid the gesture hint | `shown` | Is the faded hint missed? | planned |
| `wagons_coupled` | Standing wagons coupled on, by a slow touch or the engine meeting them (shunting, couple-while-moving) | `count`, `end` (`front` \| `back`) | Do players pick up wagons they left? | planned |
| `wagons_uncoupled` | A wagon tap uncoupled it and every wagon behind (shunting) | `count`, `on_siding` | Do players shunt? | planned |
| `coupling_failed` | Backing in too fast banged the buffers and nothing coupled | `reason` (`too_fast`) | Is the gentle coupling too hard? | planned |
| `shipped_layout_restore_asked` | Back to the shipped layout opened its Yes / No question | — | How often is the throw-away asked for? | planned |
| `shipped_layout_restore_cancelled` | The question was closed without throwing the layout away | `via` (`no` \| `escape` \| `button`) | How many layouts does the question save? | planned |
| `hill_placed` | The Hill tool dropped a hill over a straight run | — | Do builders add tunnels? | planned |
| `hill_removed` | Remove on a hill's square took the hill away | — | Do builders get rid of hills? | planned |
| `throttle_held` | A hold on Faster or Slower ended after stepping at least two notches (at most once a minute) | `direction` (`up` \| `down`), `notches`, `ms`, `source` (`key` \| `pointer`) | Do players hold rather than tap? | planned |
| `auto_run_toggled` | Just watch was switched on or off (button, A key, or a driving input taking over) | `running`, `source` (`button` \| `key` \| `takeover`), `seconds_on?` | Do players use Just watch, and for how long? | planned |
| `saved_layout_created` | Save as new made a new named entry | `slot_count` | Do players keep more than one railway? | planned |
| `saved_layout_deleted` | An entry was deleted from the Layouts list | `slot_count` | How often are saved railways thrown away? | planned |
| `layout_renamed` | A layout got a new name (the editor's Name box, or rename in the Layouts list) | `name_length`, `source` (`editor` \| `list`) | Do builders name their railways? | planned |
| `layout_exported` | Download layout saved the railway as a file | `piece_count` | Do players take railways off the browser? | planned |
| `layout_imported` | Load layout drew a railway from a file | `piece_count` | Do exported railways get loaded again? | planned |
| `layout_import_failed` | Load layout refused a file | `reason` (`not_layout` \| `too_big` \| `damaged` \| `newer`) | Why are layout files refused? | planned |
| `station_picked` | The Station tool picked a station by tapping its platform | `station_count`, `is_first` | Do builders work on stations other than the first? | planned |
| `shipped_layout_picked` | Single loop or Junction swapped the table to that layout | `layout` (`single_loop` \| `junction`), `previous` | Which shipped layout do players choose? | planned |
