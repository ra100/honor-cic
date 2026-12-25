# First Battle of Hancock: sources, plot and caveats

The viewer replays a reconstruction. Every number carries an evidence label:

- **P**: *The Short Victorious War*, quoted from the chapter named.
- **W**: the Honorverse wiki.
- **D**: derived by calculation from sourced inputs.
- **S**: speculative. The novel leaves a lot open here, and these values fill the gaps. They are never canon.

## Sources
- David Weber, *The Short Victorious War*, chapters 17, 28 to 32 and the appendix (Baen).
- Honorverse wiki: First Battle of Hancock, Hancock System, Cruiser Squadron 17, Rear Admiral Chin's Battle Squadron and the ship class pages.
- *On Basilisk Station*, chapters 29 and 30, for the missile drives of the period: 42,500 g for three minutes.

## Before the replay starts
Chin comes in from the hyper limit at 2 km/s² and turns over about five and a half hours later (P). Sarnow's ships build up to 14,108 km/s on the same course, shut down their drives and wait for her, towing pods (P). Chin's scouts see only the five minelayers, which carry half the base's staff away, and take them for the battlecruisers (P). The replay opens ten minutes before the first salvo. The first salvo is at T+10:00, about eight hours after Chin arrived (D).

## The plot, worked through
Accelerations use g = 9.80665 m/s². Distances are along Chin's course.

- **The ambush.** Range 7.0 million km, Chin at 19,702 km/s and the task group at 14,108, so she overtakes at 5,594 km/s (P). The missiles take 170 seconds (D).
- **The first salvo.** 900 missiles, almost a third of them electronic warfare birds (P). The task group's battlecruisers, three of its heavy cruisers and the light cruisers have 230 tubes on a broadside here (S mix), the other five heavy cruisers 60, and 61 pods of ten make up the other 610: 45 behind the battlecruisers (P) and two for each of the eight heavy cruisers (D, from the firepower the novel gives a cruiser division).
- **The decoys.** Chin sees sixteen superdreadnoughts 106.9 million km away (P). That fixes where the base is in this plot. She brakes for seven minutes at 461 g (D: the two forces separate at 9.45 km/s² and the task group makes 4.93, both P).
- **The mines.** When she resumes the chase the task group is 2.96 minutes from the field and Chin 7.53 (P). The field stands where the task group meets it on time. Chin gets there after 7.1 minutes (D).
- **The turn.** Fifteen degrees to starboard (P) at 19,000 km/s needs eighteen minutes of thrust across the course at 503 g (D), so the track bends slowly.
- **Danislav.** He arrives at 8,000 km/s and accelerates at 430 g (P). Rollins sees him at 12,000 km/s, sixteen minutes later (D). Chin is trapped 26 minutes after he arrives (P). How long after the first salvo he arrives is not given: 27 minutes is S.

## Where the novel disagrees with itself

| In the novel | Used here | Why |
|---|---|---|
| Sarnow reaches 14,108 km/s after 3 h 52 min | 5 h 52 min, before the replay | Only that fits where the two forces meet. |
| His run is quoted at .986 gees | .986 km/s² | .986 g gives about 200 km/s in that time. |
| The minefield was ordered 98 million km from the base | about 90 | The chase and the 106.9 million km to the decoys put it there. |
| The range falls below 3 million km in the chase | never below 4.5 | The quoted accelerations do not allow it. |
| "Little more than" 5 million km at the 258-missile broadside | 4.7 | Same reason. The range check allows 8%. |
| Chin's distance to the base | about 10 million km more than her braking implies | The distance to the decoys is a sensor reading, so it wins. |

## Reconstruction choices (S)
- **Geometry.** The primary is an M5 dwarf (W) with an 11 light-minute limit (P). The base is 6 light-minutes out. Chin's course passes 2 light-minutes from the star. The asteroid belt is canon, its distance is not.
- **Date.** The year is the wiki's. March comes from its page on HMS Cassandra. The day is unknown.
- **Ship lists.** Named ships are P or W. Chin's 43 light warships (W) are split into 9 heavy cruisers, 12 light cruisers and 22 destroyers; Rollins's and Danislav's screens are split the same way. Classes that no source names are the wiki's typical ones for 1905, and their missing dimensions, tubes and defenses are extrapolated from the nearest known class.
- **Rate of fire.** The novel counts four salvos: 900, a few dozen at Malik, 258 and 24. All others are S in size and timing. The real fire was heavier: the replay carries fewer salvos so that they can be told apart.
- **Hits.** Defense constants and seeds are set so that hits fall in the novel's order: 22 of the 258 get through and 2 of the 24.
- **Crusader.** The novel destroys Commodore Van Slyke's flagship without naming her. The wiki names Crusader.
- **Mines.** Thousands of lasers (P), 2,600 here. They fire within 30,000 km. In the novel each picks its own target; here they are spread over the ships the novel says were hit, and over the destroyers.
- **Arethusa.** The wiki lists her lost. The novel does not say when.
- **After the turn.** The losses are in the novel's order. The minutes between them are S.
- **Contact warheads.** The hits that finish Malik are contact nuclear warheads (P), drawn as laserheads.
- **Formations and turns.** Spacing is S. Cruiser Squadron 17 and Warlock are drawn apart from the battlecruisers because they break away.

## Not shown
- The approach, the destroyed picket outside Seaford Nine and the run of the minelayers' evacuees after they leave.
- Sarnow's scattering ships one by one, and the eight drones that cover Nike and Cassandra. The task group is drawn as one body on their course.
- The surrender. Danislav catches Chin later (P), and 43 ships surrender, with five dreadnoughts and two battlecruisers among them (W). Here 42 are left, because the counts for ships lost and ships present come from different sources.

## Calibration
`npm run calibrate -- hancock`: 91.5% of the 258 are stopped (canon 91.5%), 91.7% of the 24 (canon 91.7%) and 69% of the follow-up at Malik (canon at least ten through, taken as 70%).

## What-if (not canon)
"Without the pods" leaves the 610 pod missiles out of the first salvo and lets the model decide the damage from there. It stops at T+20:30, where Chin turns back to the chase in the novel. Everything it shows is S.
