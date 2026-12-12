/* Exercise library: cues, common mistakes, muscles, YouTube tutorial searches, gym station and animation keyframes.
   Keyframe format is documented at the top of js/figure.js. Quick reference (world units, ground y = 0, figure faces +x):
     standing hip height ST = -86.3, flat-foot ankle height AY = -5.4, shoulder joint is 46 above the hip along the spine.
   Muscle keys: chest delts biceps triceps forearms abs obliques traps lats lower-back glutes hip-flexors quads hamstrings adductors calves heart */
(function () {
  const yt = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
  const ST = -86.3, AY = -5.4;
  const STAND = { hx: 0, hy: ST, t: 0, nk: 0, ax: 0, ay: AY, az: 9 };

  const EXERCISES = [
    /* ---------------- Legs ---------------- */
    {
      id: 'back-squat', name: 'Barbell Back Squat', muscle: 'Legs', equipment: 'Barbell', station: 'rack', difficulty: 'Intermediate',
      primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'lower-back', 'abs'],
      cues: ['Bar on upper traps, brace your core', 'Sit hips back and down', 'Knees track over toes', 'Drive up through mid-foot'],
      mistakes: ['Knees caving inward on the way up', 'Heels lifting off the floor', 'Chest collapsing so the bar drifts forward', 'Cutting depth short of parallel'],
      alternatives: ['goblet-squat', 'bulgarian-split-squat', 'bodyweight-squat'],
      video: yt('barbell back squat proper form tutorial'),
      anim: { anchor: 'world', props: ['rack', 'barbell-back'], grip: 'bar-back', effort: 'back', dur: 1150, dur2: 850, hold: [350, 150],
        phases: { out: 'Sit back & down – 2s', back: 'Drive up through mid-foot', start: 'Brace', end: 'Hit depth' },
        frames: [
          { hx: -1, hy: ST, t: 6, nk: -6, ax: 2, ay: AY, az: 11, gz: 25, eb: 1, ef: 0.8, kf: 0.25 },
          { hx: -19, hy: -46, t: 46, nk: -30, kf: 0.5 }] }
    },
    {
      id: 'goblet-squat', name: 'Goblet Squat', muscle: 'Legs', equipment: 'Kettlebell', station: 'kettlebells', difficulty: 'Beginner',
      primary: ['quads', 'glutes'], secondary: ['adductors', 'abs', 'forearms'],
      cues: ['Hold the bell at your chest', 'Elbows inside knees at the bottom', 'Chest stays up', 'Stand tall and squeeze glutes'],
      mistakes: ['Letting the bell pull the chest forward', 'Rising onto the toes', 'Knees collapsing inward'],
      alternatives: ['bodyweight-squat', 'back-squat'],
      video: yt('goblet squat proper form tutorial'),
      anim: { anchor: 'world', props: ['kettlebell'], kbHang: 'down', grip: 'chest', chestGap: 5, effort: 'back', dur: 1100, dur2: 800, hold: [250, 250],
        phases: { out: 'Sit between the heels – 2s', back: 'Drive up', end: 'Elbows inside knees' },
        frames: [
          { hx: -1, hy: ST, t: 3, nk: -3, ax: 2, ay: AY, az: 12, gz: 4, ef: 0.3, kf: 0.3 },
          { hx: -14, hy: -44, t: 30, nk: -22, kf: 0.7 }] }
    },
    {
      id: 'bodyweight-squat', name: 'Bodyweight Squat', muscle: 'Legs', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['quads', 'glutes'], secondary: ['hamstrings', 'abs'],
      cues: ['Feet shoulder-width, toes slightly out', 'Arms reach forward as you sit back', 'Thighs to parallel', 'Stand all the way up'],
      mistakes: ['Knees shooting forward with heels up', 'Rounding the lower back at the bottom', 'Bouncing out of the hole'],
      alternatives: ['goblet-squat', 'lunge'],
      video: yt('bodyweight squat proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'back', dur: 1000, dur2: 750, hold: [200, 150],
        frames: [
          { hx: -1, hy: ST, t: 4, ax: 2, ay: AY, az: 12, ua: 4, fa: 4, kf: 0.3 },
          { hx: -20, hy: -44, t: 38, nk: -25, ua: 84, fa: 86, kf: 0.6 }] }
    },
    {
      id: 'lunge', name: 'Dumbbell Lunge', muscle: 'Legs', equipment: 'Dumbbells', station: 'dumbbells', difficulty: 'Beginner',
      primary: ['quads', 'glutes'], secondary: ['hamstrings', 'adductors', 'calves'],
      cues: ['Step forward, torso tall', 'Back knee drops toward the floor', 'Front knee stays over the ankle', 'Push back to start'],
      mistakes: ['Stepping too short so the knee shoots past the toes', 'Front knee caving in', 'Leaning the torso forward'],
      alternatives: ['bulgarian-split-squat', 'goblet-squat'],
      video: yt('dumbbell lunge proper form tutorial'),
      anim: { anchor: 'world', props: ['dumbbells'], effort: 'back', dur2: 450, hold: [250, 200],
        phases: { out: 'Step & lower – 2s', back: 'Push back to stand', end: 'Knee just above floor' },
        frames: [
          { hx: -21, hy: ST, t: 0, lax: -22, lay: AY, rax: -20, ray: AY, az: 8, lft: 90, rft: 90, ua: 2, fa: 2, d: 350 },
          { hx: -12, hy: -84, rax: 6, ray: -26, d: 350 },
          { hx: 2, hy: -80, rax: 40, ray: AY, lay: -7, lft: 72, d: 650 },
          { hx: 12, hy: -48, t: 4, lax: -22, lay: -13, lft: 45 }] }
    },
    {
      id: 'bulgarian-split-squat', name: 'Bulgarian Split Squat', muscle: 'Legs', equipment: 'Dumbbells + bench', station: 'bench', difficulty: 'Intermediate',
      primary: ['quads', 'glutes'], secondary: ['adductors', 'hamstrings', 'abs'],
      cues: ['Rear foot laces-down on the bench', 'Drop straight down', 'Front shin roughly vertical', 'Drive through the front heel'],
      mistakes: ['Front foot too close to the bench', 'Pushing off the back leg', 'Hips twisting open'],
      alternatives: ['lunge', 'goblet-squat'],
      video: yt('bulgarian split squat proper form tutorial'),
      anim: { anchor: 'world', props: ['bench', 'dumbbells'], benchX: -52, effort: 'back', dur: 1100, dur2: 800, hold: [200, 200],
        phases: { out: 'Drop straight down – 2s', back: 'Drive through front heel' },
        frames: [
          { hx: 8, hy: -82.5, t: 4, lax: -26, lay: -43.5, lft: -80, rax: 36, ray: AY, az: 8, ua: 2, fa: 2 },
          { hx: 6, hy: -47, t: 14, nk: -10 }] }
    },
    {
      id: 'romanian-deadlift', name: 'Romanian Deadlift', muscle: 'Legs', equipment: 'Barbell', station: 'platform', difficulty: 'Intermediate',
      primary: ['hamstrings', 'glutes'], secondary: ['lower-back', 'forearms', 'traps'],
      cues: ['Soft knees, push hips back', 'Bar slides down the thighs', 'Flat back, feel the hamstring stretch', 'Squeeze glutes to stand'],
      mistakes: ['Squatting it down instead of hinging', 'Rounding the back to reach lower', 'Bar drifting away from the legs'],
      alternatives: ['deadlift', 'kb-swing', 'glute-bridge'],
      video: yt('romanian deadlift proper form tutorial'),
      anim: { anchor: 'world', props: ['platform', 'barbell'], plateR: 18, effort: 'back', dur: 1300, dur2: 850, hold: [250, 250],
        phases: { out: 'Hinge back – 3s', back: 'Squeeze glutes to stand', end: 'Hamstring stretch' },
        frames: [
          { hx: 3, hy: ST, t: 0, gx: 7, gy: -76, gz: 17, ax: 0, ay: AY, az: 9 },
          { hx: -22, hy: -82, t: 75, nk: -45, gx: 9, gy: -37 }] }
    },
    {
      id: 'calf-raise', name: 'Standing Calf Raise', muscle: 'Legs', equipment: 'Dumbbells', station: 'dumbbells', difficulty: 'Beginner',
      primary: ['calves'], secondary: ['forearms'],
      cues: ['Rise onto the balls of your feet', 'Pause and squeeze at the top', 'Lower all the way down slowly', 'Knees straight but not locked'],
      mistakes: ['Bouncing through the bottom', 'Rolling onto the outer edge of the foot', 'Rushing the lowering'],
      alternatives: ['lunge', 'bodyweight-squat'],
      video: yt('standing calf raise proper form tutorial'),
      anim: { anchor: 'world', props: ['dumbbells'], effort: 'out', dur: 500, dur2: 900, hold: [150, 500],
        phases: { out: 'Rise up', back: 'Lower – 2s', end: 'Squeeze at the top' },
        frames: [
          { hx: 0, hy: ST, ax: 0, ay: AY, az: 8, ft: 90, ua: 2, fa: 2 },
          { hx: 5.7, hy: -93.9, ax: 5.7, ay: -12.95, ft: 45 }] }
    },

    /* ---------------- Back ---------------- */
    {
      id: 'deadlift', name: 'Deadlift', muscle: 'Back', equipment: 'Barbell', station: 'platform', difficulty: 'Advanced',
      primary: ['glutes', 'hamstrings', 'lower-back'], secondary: ['quads', 'traps', 'lats', 'forearms'],
      cues: ['Bar over mid-foot', 'Hinge, flat back, chest up', 'Push the floor away', 'Lock out with glutes, not lower back'],
      mistakes: ['Rounding the lower back off the floor', 'Hips shooting up first', 'Bar drifting away from the shins', 'Leaning back at lockout'],
      alternatives: ['romanian-deadlift', 'kb-swing', 'hip-thrust'],
      video: yt('conventional deadlift proper form tutorial'),
      anim: { anchor: 'world', props: ['platform', 'barbell'], plateR: 20, effort: 'out', dur: 650, dur2: 700, hold: [450, 350],
        phases: { out: 'Push the floor away', back: 'Hinge & lower', end: 'Lockout – squeeze glutes', start: 'Reset & brace' },
        frames: [
          { hx: -30, hy: -54.2, t: 63, nk: -40, gx: 6, gy: -20, gz: 19, ax: 0, ay: AY, az: 10, d: 650 },
          { hx: -24, hy: -74, t: 50, nk: -30, gx: 7, gy: -50, d: 600 },
          { hx: 3, hy: ST, t: 0, nk: 0, gx: 6, gy: -76 }] }
    },
    {
      id: 'barbell-row', name: 'Bent-Over Row', muscle: 'Back', equipment: 'Barbell', station: 'platform', difficulty: 'Intermediate',
      primary: ['lats', 'traps'], secondary: ['biceps', 'delts', 'lower-back', 'forearms'],
      cues: ['Hinge to ~45°, soft knees', 'Pull bar to lower ribs', 'Lead with elbows', 'Keep torso still'],
      mistakes: ['Torso rising with every rep', 'Jerking the weight with the hips', 'Shrugging instead of pulling the elbows back'],
      alternatives: ['db-row', 'seated-cable-row'],
      video: yt('barbell bent over row proper form tutorial'),
      anim: { anchor: 'world', props: ['platform', 'barbell'], plateR: 15, effort: 'out', dur: 550, dur2: 850, hold: [200, 250],
        phases: { out: 'Row to the ribs', back: 'Lower – 2s', end: 'Squeeze shoulder blades' },
        frames: [
          { hx: -20, hy: -80, t: 62, nk: -40, gx: 16, gy: -46, gz: 18, ax: 0, ay: AY, az: 10 },
          { gx: 6, gy: -82, ef: 0.3 }] }
    },
    {
      id: 'pull-up', name: 'Pull-Up', muscle: 'Back', equipment: 'Pull-up bar', station: 'pullup', difficulty: 'Intermediate',
      primary: ['lats'], secondary: ['biceps', 'traps', 'forearms', 'abs'],
      cues: ['Full hang, shoulders engaged', 'Drive elbows down to ribs', 'Chin over the bar', 'Lower all the way down'],
      mistakes: ['Kipping or swinging the legs', 'Half reps that never reach a dead hang', 'Craning the neck to get the chin over'],
      alternatives: ['lat-pulldown', 'seated-cable-row'],
      video: yt('pull up proper form tutorial'),
      anim: { anchor: 'hands', at: [0, -178], props: ['pullbar'], effort: 'out', dur: 800, dur2: 1100, hold: [300, 300],
        phases: { out: 'Pull elbows to ribs', back: 'Lower – 2s', end: 'Chin over the bar', start: 'Dead hang' },
        frames: [
          { t: -4, gx: 1, gy: -56, gz: 24, ef: 1, th: 14, sh: -72, ft: 40 },
          { t: -12, nk: -8, gx: 12, gy: -14, gz: 28, ef: 1.3, th: 24, sh: -70 }] }
    },
    {
      id: 'lat-pulldown', name: 'Lat Pulldown', muscle: 'Back', equipment: 'Cable', station: 'cable', difficulty: 'Beginner',
      primary: ['lats'], secondary: ['biceps', 'traps', 'delts'],
      cues: ['Thighs locked under the pads', 'Slight lean back', 'Pull bar to upper chest', 'Control it back up'],
      mistakes: ['Pulling the bar behind the neck', 'Leaning way back to swing the weight', 'Letting the stack slam at the top'],
      alternatives: ['pull-up', 'seated-cable-row'],
      video: yt('lat pulldown proper form tutorial'),
      anim: { anchor: 'world', props: ['cable', 'seat', 'kneepad'], pulley: [4, -192], seat: [-24, 10, -44], kneepad: [22, -60], effort: 'out', dur: 750, dur2: 1000, hold: [150, 250],
        phases: { out: 'Pull to upper chest', back: 'Control it up – 2s', end: 'Squeeze lats' },
        frames: [
          { hx: -6, hy: -53, t: -8, nk: -12, gx: 4, gy: -160, gz: 34, ef: 1, ax: 32, ay: AY, az: 12 },
          { t: -16, nk: -4, gx: 6, gy: -110, gz: 30, ef: 1.6 }] }
    },
    {
      id: 'seated-cable-row', name: 'Seated Cable Row', muscle: 'Back', equipment: 'Cable', station: 'cable', difficulty: 'Beginner',
      primary: ['lats', 'traps'], secondary: ['biceps', 'delts', 'lower-back'],
      cues: ['Sit tall, knees soft', 'Pull the handle to your belly button', 'Squeeze shoulder blades together', 'Let arms extend without slumping'],
      mistakes: ['Rocking the torso back and forth', 'Rounding forward on the return', 'Elbows flaring high'],
      alternatives: ['barbell-row', 'db-row'],
      video: yt('seated cable row proper form tutorial'),
      anim: { anchor: 'world', props: ['row-seat'], effort: 'out', dur: 650, dur2: 950, hold: [150, 250],
        phases: { out: 'Row to the belly', back: 'Reach forward – 2s', end: 'Squeeze shoulder blades' },
        frames: [
          { hx: -24, hy: -38.5, t: 8, nk: -6, gx: 34, gy: -78, gz: 7, ax: 42, ay: -21, az: 10, ft: 62 },
          { t: -6, nk: 4, gx: 0, gy: -74, gz: 12, ef: 0.25 }] }
    },
    {
      id: 'db-row', name: 'One-Arm Dumbbell Row', muscle: 'Back', equipment: 'Dumbbell + bench', station: 'bench', difficulty: 'Beginner',
      primary: ['lats'], secondary: ['traps', 'biceps', 'delts'],
      cues: ['Hand and knee on the bench, back flat', 'Pull the dumbbell to your hip pocket', 'Elbow brushes your side', 'Lower to a full stretch'],
      mistakes: ['Twisting the torso to heave the weight', 'Pulling to the chest instead of the hip', 'Shrugging the shoulder up'],
      alternatives: ['barbell-row', 'seated-cable-row'],
      video: yt('one arm dumbbell row proper form tutorial'),
      anim: { anchor: 'world', props: ['bench', 'dumbbell'], effort: 'out', dur: 600, dur2: 950, hold: [150, 250],
        phases: { out: 'Row to the hip', back: 'Lower – 2s', end: 'Squeeze' },
        frames: [
          { hx: -28, hy: -85, t: 80, nk: -55, lgx: 22, lgy: -46.5, lgz: 10, rgx: 18, rgy: -38, rgz: 14, lax: -70, lay: -46, lft: -70, rax: -36, ray: AY, raz: 13 },
          { rgx: -6, rgy: -84, ef: 0.1 }] }
    },

    /* ---------------- Chest ---------------- */
    {
      id: 'bench-press', name: 'Bench Press', muscle: 'Chest', equipment: 'Barbell', station: 'bench', difficulty: 'Intermediate',
      primary: ['chest'], secondary: ['triceps', 'delts'],
      cues: ['Shoulder blades pinched, slight arch', 'Feet planted', 'Lower to lower chest', 'Press up and slightly back'],
      mistakes: ['Bouncing the bar off the chest', 'Elbows flared to 90°', 'Butt lifting off the bench', 'Wrists bent back'],
      alternatives: ['push-up', 'incline-db-press', 'dips'],
      video: yt('barbell bench press proper form tutorial'),
      anim: { anchor: 'world', props: ['bench-press-rack', 'bench', 'barbell'], plateR: 18, effort: 'back', dur: 1000, dur2: 700, hold: [300, 200],
        phases: { out: 'Lower to chest – 2s', back: 'Press up & back', end: 'Touch, stay tight', start: 'Lockout' },
        frames: [
          { hx: 22, hy: -49.5, t: -90, nk: 8, gx: -20, gy: -105, gz: 25, ef: 0.5, ax: 52, ay: AY, az: 16 },
          { gx: -10, gy: -63 }] }
    },
    {
      id: 'incline-db-press', name: 'Incline Dumbbell Press', muscle: 'Chest', equipment: 'Dumbbells + bench', station: 'bench', difficulty: 'Intermediate',
      primary: ['chest', 'delts'], secondary: ['triceps'],
      cues: ['Bench at 30–45°', 'Dumbbells start at upper chest', 'Press up and slightly in', 'Lower under control to a stretch'],
      mistakes: ['Bench set too steep (turns into a shoulder press)', 'Clanking the dumbbells at the top', 'Arching off the bench'],
      alternatives: ['bench-press', 'push-up'],
      video: yt('incline dumbbell press proper form tutorial'),
      anim: { anchor: 'world', props: ['incline', 'dumbbells'], effort: 'back', dur: 1000, dur2: 700, hold: [200, 200],
        phases: { out: 'Lower to upper chest – 2s', back: 'Press up & in' },
        frames: [
          { hx: 10, hy: -50, t: -45, nk: 10, gx: 2, gy: -131, gz: 14, ef: 0.4, ax: 50, ay: AY, az: 14 },
          { gx: -13, gy: -88, gz: 26, ef: 1.4 }] }
    },
    {
      id: 'db-fly', name: 'Dumbbell Fly', muscle: 'Chest', equipment: 'Dumbbells + bench', station: 'bench', difficulty: 'Intermediate',
      primary: ['chest'], secondary: ['delts', 'biceps'],
      cues: ['Slight, fixed bend in the elbows', 'Open wide like hugging a tree', 'Stop at a comfortable stretch', 'Squeeze the chest to bring them up'],
      mistakes: ['Turning it into a press by bending the elbows', 'Going too heavy and too deep', 'Letting the weights crash together'],
      alternatives: ['cable-crossover', 'bench-press'],
      video: yt('dumbbell chest fly proper form tutorial'),
      anim: { anchor: 'world', props: ['bench', 'dumbbells'], views: ['3/4', 'side', 'front'], effort: 'back', dur: 1100, dur2: 800, hold: [200, 250],
        phases: { out: 'Open wide – 2s', back: 'Hug it back up', end: 'Feel the stretch' },
        frames: [
          { hx: 22, hy: -49.5, t: -90, nk: 8, gx: -24, gy: -104, gz: 13, ef: 0.3, ax: 52, ay: AY, az: 16 },
          { gx: -24, gy: -60, gz: 56, ef: 1.4 }] }
    },
    {
      id: 'push-up', name: 'Push-Up', muscle: 'Chest', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['chest', 'triceps'], secondary: ['delts', 'abs'],
      cues: ['Hands under shoulders', 'Body in one straight line', 'Elbows ~45° from body', 'Chest to just above floor'],
      mistakes: ['Hips sagging toward the floor', 'Elbows flared straight out', 'Half reps', 'Head dropping first'],
      alternatives: ['bench-press', 'dips'],
      video: yt('push up proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'back', dur: 900, dur2: 600, hold: [150, 150],
        phases: { out: 'Lower – 2s', back: 'Push the floor away' },
        frames: [
          { hx: -2.95, hy: -44.4, t: 68, gx: 44, gy: -5.5, gz: 17, ef: 0.6, ax: -78, ay: -14.65, az: 6, ft: 15 },
          { hx: 2.84, hy: -20.5, t: 85.6 }] }
    },
    {
      id: 'dips', name: 'Parallel Bar Dips', muscle: 'Chest', equipment: 'Dip bars', station: 'pullup', difficulty: 'Intermediate',
      primary: ['chest', 'triceps'], secondary: ['delts'],
      cues: ['Start locked out, shoulders down', 'Lean slightly forward for chest', 'Lower until shoulders reach elbow height', 'Press back to lockout'],
      mistakes: ['Shrugging shoulders up to the ears', 'Dropping too deep too fast', 'Swinging the legs'],
      alternatives: ['push-up', 'bench-press', 'tricep-pushdown'],
      video: yt('parallel bar dips proper form tutorial'),
      anim: { anchor: 'hands', at: [4, -108], props: ['dipbars'], effort: 'back', dur: 1000, dur2: 700, hold: [200, 200],
        phases: { out: 'Lower – 2s', back: 'Press to lockout' },
        frames: [
          { t: 6, gx: 2, gy: 55, gz: 22, ef: 0.3, th: 20, sh: -70, ft: 50 },
          { t: 24, nk: -14, gx: -8, gy: 23, ef: 0.5, th: 34, sh: -50 }] }
    },
    {
      id: 'cable-crossover', name: 'Cable Crossover', muscle: 'Chest', equipment: 'Cable', station: 'cable', difficulty: 'Intermediate',
      primary: ['chest'], secondary: ['delts', 'biceps'],
      cues: ['Staggered stance, slight forward lean', 'Soft bend in the elbows', 'Sweep hands down and together', 'Squeeze, then open slowly'],
      mistakes: ['Bending the elbows to press', 'Letting the cables yank you backward', 'Shrugging'],
      alternatives: ['db-fly', 'push-up'],
      video: yt('cable crossover chest fly proper form tutorial'),
      anim: { anchor: 'world', props: ['cable-dual'], views: ['front', '3/4', 'side'], effort: 'out', dur: 750, dur2: 1000, hold: [150, 300],
        phases: { out: 'Sweep together', back: 'Open slowly – 2s', end: 'Squeeze the chest' },
        frames: [
          { hx: -4, hy: -86, t: 12, nk: -10, gx: 4, gy: -150, gz: 58, ef: 0.9, lax: -14, rax: 8, ay: AY, az: 12 },
          { gx: 32, gy: -104, gz: 5, ef: 0.5 }] }
    },

    /* ---------------- Shoulders ---------------- */
    {
      id: 'overhead-press', name: 'Overhead Press', muscle: 'Shoulders', equipment: 'Barbell', station: 'rack', difficulty: 'Intermediate',
      primary: ['delts', 'triceps'], secondary: ['traps', 'abs', 'chest'],
      cues: ['Bar rests on front delts', 'Squeeze glutes, ribs down', 'Press straight up, head through at top', 'Lower under control'],
      mistakes: ['Leaning back into a standing incline press', 'Pressing the bar around the face', 'Flaring the ribs'],
      alternatives: ['shoulder-press-db', 'lateral-raise'],
      video: yt('barbell overhead press proper form tutorial'),
      anim: { anchor: 'world', props: ['rack', 'barbell'], plateR: 16, effort: 'out', dur: 450, dur2: 650, hold: [250, 300],
        phases: { out: 'Press up', back: 'Lower to delts – 2s', end: 'Lockout, head through', start: 'Brace' },
        frames: [
          { hx: 0, hy: ST, t: -2, gx: 10, gy: -135, gz: 20, ef: 0.5, ax: 0, ay: AY, az: 9 },
          { t: -6, nk: -14, gx: 12, gy: -164 },
          { t: -2, nk: 0, gx: 2, gy: -189 }] }
    },
    {
      id: 'shoulder-press-db', name: 'Dumbbell Shoulder Press', muscle: 'Shoulders', equipment: 'Dumbbells', station: 'dumbbells', difficulty: 'Beginner',
      primary: ['delts'], secondary: ['triceps', 'traps'],
      cues: ['Dumbbells at ear height', 'Brace, don\'t arch', 'Press up and slightly in', 'Lower to start'],
      mistakes: ['Arching the lower back', 'Stopping halfway down', 'Banging the dumbbells together'],
      alternatives: ['overhead-press', 'lateral-raise'],
      video: yt('dumbbell shoulder press proper form tutorial'),
      anim: { anchor: 'world', props: ['dumbbells'], views: ['front', 'side'], effort: 'out', dur: 550, dur2: 850, hold: [200, 200],
        phases: { out: 'Press up & in', back: 'Lower to ears – 2s' },
        frames: [
          { ...STAND, gx: 4, gy: -140, gz: 27, ef: 1.6 },
          { gx: 1, gy: -188, gz: 13, ef: 0.6 }] }
    },
    {
      id: 'lateral-raise', name: 'Lateral Raise', muscle: 'Shoulders', equipment: 'Dumbbells', station: 'dumbbells', difficulty: 'Beginner',
      primary: ['delts'], secondary: ['traps'],
      cues: ['Slight bend in the elbows', 'Lead with the elbows, not the hands', 'Raise to shoulder height', 'Lower slowly'],
      mistakes: ['Swinging with the hips', 'Shrugging the weight up with the traps', 'Raising far above shoulder height'],
      alternatives: ['shoulder-press-db', 'face-pull'],
      video: yt('dumbbell lateral raise proper form tutorial'),
      anim: { anchor: 'world', props: ['dumbbells'], views: ['front', 'side'], effort: 'out', dur: 650, dur2: 950, hold: [150, 250],
        phases: { out: 'Raise out to the sides', back: 'Lower – 2s', end: 'Pause at shoulder height' },
        frames: [
          { ...STAND, t: 3, ua: 2, fa: 6, uab: 8, fab: 10 },
          { ua: 10, fa: 16, uab: 84, fab: 78 }] }
    },
    {
      id: 'face-pull', name: 'Face Pull', muscle: 'Shoulders', equipment: 'Cable', station: 'cable', difficulty: 'Beginner',
      primary: ['delts', 'traps'], secondary: ['biceps'],
      cues: ['Rope at face height', 'Pull toward your eyes', 'Elbows high, hands apart', 'Squeeze the rear delts'],
      mistakes: ['Pulling to the chest', 'Leaning back to move more weight', 'Elbows dropping below the hands'],
      alternatives: ['lateral-raise', 'seated-cable-row'],
      video: yt('cable face pull proper form tutorial'),
      anim: { anchor: 'world', props: ['cable'], pulley: [52, -150], effort: 'out', dur: 600, dur2: 900, hold: [150, 300],
        phases: { out: 'Pull to your eyes', back: 'Arms long – 2s', end: 'Squeeze rear delts' },
        frames: [
          { hx: -4, hy: ST, t: -6, nk: 0, gx: 40, gy: -140, gz: 8, ef: 0.2, ax: -6, ay: AY, az: 10 },
          { gx: 6, gy: -151, gz: 25, ef: 1.8 }] }
    },

    /* ---------------- Arms ---------------- */
    {
      id: 'bicep-curl', name: 'Dumbbell Curl', muscle: 'Arms', equipment: 'Dumbbells', station: 'dumbbells', difficulty: 'Beginner',
      primary: ['biceps'], secondary: ['forearms'],
      cues: ['Elbows stay at your sides', 'Curl without swinging', 'Squeeze at the top', 'Lower slowly'],
      mistakes: ['Swinging the torso', 'Elbows drifting forward', 'Dropping the weight on the way down'],
      alternatives: ['hammer-curl', 'pull-up'],
      video: yt('dumbbell bicep curl proper form tutorial'),
      anim: { anchor: 'world', props: ['dumbbells'], effort: 'out', dur: 600, dur2: 950, hold: [100, 250],
        phases: { out: 'Curl up', back: 'Lower – 2s', end: 'Squeeze' },
        frames: [{ ...STAND, ua: 0, fa: 2 }, { ua: -6, fa: 142 }] }
    },
    {
      id: 'hammer-curl', name: 'Hammer Curl', muscle: 'Arms', equipment: 'Dumbbells', station: 'dumbbells', difficulty: 'Beginner',
      primary: ['biceps', 'forearms'], secondary: [],
      cues: ['Palms face each other the whole time', 'Elbows pinned to your sides', 'Curl to shoulder height', 'Control the lowering'],
      mistakes: ['Rotating the wrists', 'Using momentum', 'Shoulders rolling forward'],
      alternatives: ['bicep-curl'],
      video: yt('dumbbell hammer curl proper form tutorial'),
      anim: { anchor: 'world', props: ['dumbbells'], neutral: true, effort: 'out', dur: 600, dur2: 950, hold: [100, 250],
        phases: { out: 'Curl up', back: 'Lower – 2s', end: 'Squeeze' },
        frames: [{ ...STAND, ua: 0, fa: 2 }, { ua: -6, fa: 140 }] }
    },
    {
      id: 'tricep-pushdown', name: 'Tricep Pushdown', muscle: 'Arms', equipment: 'Cable', station: 'cable', difficulty: 'Beginner',
      primary: ['triceps'], secondary: ['forearms'],
      cues: ['Elbows pinned to sides', 'Push down to full lockout', 'Squeeze triceps', 'Slow on the way up'],
      mistakes: ['Elbows drifting forward and back', 'Leaning over the bar', 'Stopping short of lockout'],
      alternatives: ['overhead-tricep-ext', 'skull-crusher', 'dips'],
      video: yt('cable tricep pushdown proper form tutorial'),
      anim: { anchor: 'world', props: ['cable'], pulley: [36, -188], effort: 'out', dur: 550, dur2: 850, hold: [100, 250],
        phases: { out: 'Push to lockout', back: 'Up to chest – 2s', end: 'Squeeze triceps' },
        frames: [
          { hx: -4, hy: ST, t: 10, nk: -8, ax: -2, ay: AY, az: 9, ua: -2, fa: 118 },
          { fa: 4 }] }
    },
    {
      id: 'skull-crusher', name: 'Skull Crusher', muscle: 'Arms', equipment: 'EZ bar + bench', station: 'bench', difficulty: 'Intermediate',
      primary: ['triceps'], secondary: ['forearms'],
      cues: ['Upper arms angled slightly back', 'Only the elbows bend', 'Lower to just behind the forehead', 'Extend to full lockout'],
      mistakes: ['Elbows flaring wide', 'Upper arms swinging', 'Going too heavy for control'],
      alternatives: ['overhead-tricep-ext', 'tricep-pushdown'],
      video: yt('ez bar skull crusher proper form tutorial'),
      anim: { anchor: 'world', props: ['bench', 'barbell'], plateR: 11, barHalf: 34, effort: 'back', dur: 950, dur2: 650, hold: [150, 150],
        phases: { out: 'Lower behind head – 2s', back: 'Extend' },
        frames: [
          { hx: 22, hy: -49.5, t: -90, nk: 8, ua: 192, fa: 190, uab: 2, ax: 52, ay: AY, az: 16 },
          { fa: 300 }] }
    },
    {
      id: 'overhead-tricep-ext', name: 'Overhead Tricep Extension', muscle: 'Arms', equipment: 'Dumbbell', station: 'dumbbells', difficulty: 'Beginner',
      primary: ['triceps'], secondary: ['abs'],
      cues: ['Hold one dumbbell with both hands', 'Elbows point at the ceiling', 'Lower behind your head', 'Extend without flaring'],
      mistakes: ['Elbows drifting out wide', 'Arching the lower back', 'Partial range of motion'],
      alternatives: ['skull-crusher', 'tricep-pushdown'],
      video: yt('dumbbell overhead tricep extension proper form tutorial'),
      anim: { anchor: 'world', props: ['dumbbell'], dbAxis: 'forearm', effort: 'out', dur: 600, dur2: 950, hold: [200, 200],
        phases: { out: 'Extend overhead', back: 'Lower behind head – 2s' },
        frames: [
          { ...STAND, gx: -15, gy: -146, gz: 2, ef: 0.3 },
          { gx: -1, gy: -186 }] }
    },

    /* ---------------- Glutes ---------------- */
    {
      id: 'glute-bridge', name: 'Glute Bridge', muscle: 'Glutes', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['glutes'], secondary: ['hamstrings', 'abs'],
      cues: ['Feet flat, hip-width', 'Drive through heels', 'Squeeze glutes at top', 'Ribs down, no back arch'],
      mistakes: ['Arching the lower back instead of using glutes', 'Feet too far away (all hamstrings)', 'Knees falling apart'],
      alternatives: ['hip-thrust', 'kb-swing'],
      video: yt('glute bridge proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'out', dur: 700, dur2: 1000, hold: [200, 500],
        phases: { out: 'Drive hips up', back: 'Lower – 2s', end: 'Squeeze glutes' },
        frames: [
          { hx: 2, hy: -9, t: -90, nk: 2, ax: 32, ay: AY, az: 9, gx: 6, gy: -4.6, gz: 19 },
          { hx: -6.3, hy: -35.4, t: -125, nk: 35 }] }
    },
    {
      id: 'hip-thrust', name: 'Barbell Hip Thrust', muscle: 'Glutes', equipment: 'Barbell + bench', station: 'bench', difficulty: 'Intermediate',
      primary: ['glutes'], secondary: ['hamstrings', 'quads', 'abs'],
      cues: ['Upper back on the bench edge', 'Chin tucked, eyes forward', 'Drive hips to full extension', 'Shins vertical at the top'],
      mistakes: ['Hyperextending the lower back', 'Pushing through the toes', 'Head thrown back'],
      alternatives: ['glute-bridge', 'romanian-deadlift'],
      video: yt('barbell hip thrust proper form tutorial'),
      anim: { anchor: 'world', props: ['bench', 'barbell'], benchX: -70, grip: 'hip', plateR: 19, effort: 'out', dur: 650, dur2: 950, hold: [200, 450],
        phases: { out: 'Drive hips up', back: 'Lower – 2s', end: 'Squeeze glutes' },
        frames: [
          { hx: -0.8, hy: -19.9, t: -50, nk: 10, ax: 38, ay: AY, az: 12, gz: 24, ef: 0.3 },
          { hx: 10, hy: -49.5, t: -90, nk: 42 }] }
    },
    {
      id: 'kb-swing', name: 'Kettlebell Swing', muscle: 'Glutes', equipment: 'Kettlebell', station: 'kettlebells', difficulty: 'Intermediate',
      primary: ['glutes', 'hamstrings'], secondary: ['lower-back', 'abs', 'forearms', 'heart'],
      cues: ['Hike the bell back like a football', 'Snap hips forward', 'Arms are just ropes', 'Bell floats to chest height'],
      mistakes: ['Squatting instead of hinging', 'Lifting the bell with the arms', 'Leaning back at the top'],
      alternatives: ['romanian-deadlift', 'hip-thrust'],
      video: yt('kettlebell swing proper form tutorial'),
      anim: { anchor: 'world', props: ['kettlebell'], effort: 'out', dur: 420, dur2: 480, hold: [60, 120],
        phases: { out: 'Snap the hips', back: 'Hike it back', end: 'Float', start: 'Load the hamstrings' },
        frames: [
          { hx: -22, hy: -78, t: 65, nk: -45, gx: -4, gy: -48, gz: 3, ax: 0, ay: AY, az: 12 },
          { hx: 0, hy: ST, t: -3, nk: 0, gx: 56, gy: -128 }] }
    },

    /* ---------------- Core ---------------- */
    {
      id: 'plank', name: 'Plank', muscle: 'Core', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['abs'], secondary: ['obliques', 'glutes', 'delts', 'quads'],
      cues: ['Elbows under shoulders', 'Squeeze glutes and quads', 'Don\'t let hips sag', 'Breathe and hold'],
      mistakes: ['Hips sagging or piking up', 'Holding your breath', 'Looking up and cranking the neck'],
      alternatives: ['dead-bug', 'bird-dog', 'mountain-climber'],
      video: yt('plank proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'hold', count: 'hold', dur: 1700,
        phases: { out: 'Brace – breathe in', back: 'Brace – breathe out' },
        frames: [
          { hx: 0.16, hy: -26, t: 81.9, nk: -4, gx: 74.2, gy: -4.5, gz: 9, ax: -80, ay: -14.65, az: 6, ft: 15 },
          { hx: 0.4, hy: -27, t: 81.2 }] }
    },
    {
      id: 'crunch', name: 'Crunch', muscle: 'Core', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['abs'], secondary: ['obliques'],
      cues: ['Knees bent, feet flat', 'Curl ribs toward hips', 'Shoulder blades just leave the floor', 'Lower slowly, keep tension'],
      mistakes: ['Yanking on the neck', 'Sitting all the way up with the hip flexors', 'Rushing the reps'],
      alternatives: ['dead-bug', 'hanging-knee-raise', 'plank'],
      video: yt('crunch proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], grip: 'chest', chestGap: 1, effort: 'out', dur: 650, dur2: 900, hold: [200, 300],
        phases: { out: 'Curl up – exhale', back: 'Lower slowly', end: 'Squeeze abs' },
        frames: [
          { hx: 6, hy: -9, t: -90, sp: 0, nk: 4, ax: 38, ay: AY, az: 9, gz: 4, ef: 0.4 },
          { sp: 36, nk: 16 }] }
    },
    {
      id: 'dead-bug', name: 'Dead Bug', muscle: 'Core', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['abs'], secondary: ['obliques', 'hip-flexors'],
      cues: ['Low back pressed into the floor', 'Arms to the ceiling, knees over hips', 'Extend opposite arm and leg', 'Move slowly, exhale as you reach'],
      mistakes: ['Lower back arching off the floor', 'Moving too fast', 'Holding the breath'],
      alternatives: ['plank', 'bird-dog', 'crunch'],
      video: yt('dead bug exercise proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], loop: 'cycle', effort: 'hold', count: 'reps', dur: 900,
        frames: [
          { hx: 10, hy: -9, t: -90, nk: 6, lua: 180, rua: 180, lfa: 180, rfa: 180, lth: 180, rth: 180, lsh: 92, rsh: 92, label: 'Reach right arm & left leg' },
          { rua: -118, rfa: -116, lth: 112, lsh: 108, label: 'Return' },
          { rua: 180, rfa: 180, lth: 180, lsh: 92, label: 'Reach left arm & right leg' },
          { lua: -118, lfa: -116, rth: 112, rsh: 108, label: 'Return' }] }
    },
    {
      id: 'bird-dog', name: 'Bird Dog', muscle: 'Core', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['lower-back', 'glutes'], secondary: ['abs', 'delts'],
      cues: ['Hands under shoulders, knees under hips', 'Reach opposite arm and leg long', 'Keep hips level', 'Pause, then switch sides'],
      mistakes: ['Rotating the hips open', 'Arching the lower back', 'Rushing the switch'],
      alternatives: ['dead-bug', 'plank'],
      video: yt('bird dog exercise proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], loop: 'cycle', effort: 'hold', count: 'reps', dur: 900,
        frames: [
          { hx: -8.4, hy: -46.1, t: 75, nk: -12, gx: 38, gy: -5.5, gz: 12, ax: -48, ay: -8, az: 8, ft: -70, label: 'Reach right arm & left leg' },
          { rgx: 120, rgy: -78, lax: -130, lay: -50, lft: 10, d: 1100, label: 'Return to all fours' },
          { rgx: 38, rgy: -5.5, lax: -48, lay: -8, lft: -70, label: 'Reach left arm & right leg' },
          { lgx: 120, lgy: -78, rax: -130, ray: -50, rft: 10, d: 1100, label: 'Return to all fours' }] }
    },
    {
      id: 'hanging-knee-raise', name: 'Hanging Knee Raise', muscle: 'Core', equipment: 'Pull-up bar', station: 'pullup', difficulty: 'Intermediate',
      primary: ['abs', 'hip-flexors'], secondary: ['obliques', 'forearms', 'lats'],
      cues: ['Dead hang, shoulders engaged', 'Curl knees up toward chest', 'Tilt the pelvis at the top', 'Lower without swinging'],
      mistakes: ['Swinging for momentum', 'Only lifting the thighs (no pelvic curl)', 'Dropping the legs'],
      alternatives: ['crunch', 'dead-bug'],
      video: yt('hanging knee raise proper form tutorial'),
      anim: { anchor: 'hands', at: [0, -178], props: ['pullbar'], effort: 'out', dur: 700, dur2: 1000, hold: [200, 300],
        phases: { out: 'Knees to chest', back: 'Lower – 2s', end: 'Curl the pelvis' },
        frames: [
          { t: -2, gx: 0, gy: -56, gz: 22, th: 12, sh: -26, ft: 40 },
          { t: -16, sp: 14, nk: 8, th: 108, sh: 8 }] }
    },

    /* ---------------- Cardio ---------------- */
    {
      id: 'jumping-jacks', name: 'Jumping Jacks', muscle: 'Cardio', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['heart', 'calves'], secondary: ['delts', 'glutes', 'adductors'],
      cues: ['Land softly on balls of feet', 'Arms fully overhead', 'Keep a steady rhythm', 'Breathe!'],
      mistakes: ['Landing flat-footed and heavy', 'Half arm swings', 'Knees locked on landing'],
      alternatives: ['high-knees', 'burpee'],
      video: yt('jumping jacks proper form'),
      anim: { view: 'front', views: ['front', 'side'], props: ['mat'], count: 'reps', effort: 'out', dur: 190,
        phases: { out: 'Jump out', back: 'Jump in' },
        frames: [
          { t: 0, ua: 0, fa: 0, uab: 10, fab: 12, tha: 3, air: 0 },
          { uab: 90, fab: 96, tha: 10, air: 9 },
          { uab: 168, fab: 172, tha: 17, air: 0 }] }
    },
    {
      id: 'high-knees', name: 'High Knees', muscle: 'Cardio', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['heart', 'hip-flexors'], secondary: ['quads', 'calves', 'abs'],
      cues: ['Drive knees to hip height', 'Stay on the balls of your feet', 'Pump the arms', 'Stay tall'],
      mistakes: ['Leaning back', 'Knees barely lifting', 'Landing on the heels'],
      alternatives: ['jumping-jacks', 'mountain-climber', 'treadmill-run'],
      video: yt('high knees exercise proper form'),
      anim: { props: ['mat'], loop: 'cycle', effort: 'cycle', count: 'cycle', dur: 260,
        frames: [
          { t: 2, rth: 95, rsh: 0, lth: -4, lsh: -8, rua: -45, rfa: 50, lua: 45, lfa: 140, air: 3, label: 'Right knee up' },
          { lth: 95, lsh: 0, rth: -4, rsh: -8, lua: -45, lfa: 50, rua: 45, rfa: 140, air: 3, label: 'Left knee up' }] }
    },
    {
      id: 'mountain-climber', name: 'Mountain Climber', muscle: 'Cardio', equipment: 'Bodyweight', station: 'mats', difficulty: 'Beginner',
      primary: ['abs', 'heart'], secondary: ['hip-flexors', 'delts', 'quads'],
      cues: ['Start in a strong push-up position', 'Drive one knee toward the chest', 'Switch legs quickly', 'Keep hips low and level'],
      mistakes: ['Hips bouncing high', 'Shoulders drifting behind the hands', 'Toes barely moving'],
      alternatives: ['plank', 'burpee', 'high-knees'],
      video: yt('mountain climber exercise proper form'),
      anim: { anchor: 'world', props: ['mat'], loop: 'cycle', effort: 'cycle', count: 'cycle', dur: 300,
        frames: [
          { hx: -2.95, hy: -44.4, t: 68, gx: 44, gy: -5.5, gz: 17, lax: -78, lay: -14.65, rax: -18, ray: -20, az: 6, lft: 15, rft: 30, label: 'Right knee in' },
          { lax: -18, lay: -20, rax: -78, ray: -14.65, lft: 30, rft: 15, hy: -45.5, label: 'Left knee in' }] }
    },
    {
      id: 'burpee', name: 'Burpee', muscle: 'Cardio', equipment: 'Bodyweight', station: 'mats', difficulty: 'Intermediate',
      primary: ['heart', 'quads', 'chest'], secondary: ['glutes', 'delts', 'abs', 'triceps'],
      cues: ['Squat and plant hands', 'Jump feet back to a plank', 'Jump feet in', 'Explode up, arms overhead'],
      mistakes: ['Sagging hips in the plank', 'Landing with locked knees', 'Rounding the back to reach the floor'],
      alternatives: ['mountain-climber', 'jumping-jacks', 'push-up'],
      video: yt('burpee proper form tutorial'),
      anim: { anchor: 'world', props: ['mat'], loop: 'cycle', effort: 'cycle', count: 'reps',
        frames: [
          { hx: 0, hy: ST, t: 0, nk: 0, ax: 2, ay: AY, az: 9, ft: 90, gx: 2, gy: -10, gz: 13, d: 420, label: 'Squat down' },
          { hx: -14, hy: -42, t: 70, nk: -30, gx: 36, gy: -5.5, gz: 16, d: 320, label: 'Jump feet back' },
          { hx: -10.95, hy: -44.4, t: 68, nk: 0, ax: -86, ay: -14.65, ft: 15, d: 320, label: 'Jump feet in' },
          { hx: -14, hy: -42, t: 70, nk: -30, ax: 2, ay: AY, ft: 90, d: 420, label: 'Stand up' },
          { hx: 0, hy: ST, t: 0, nk: 0, gx: 2, gy: -10, gz: 13, d: 260, label: 'Jump!' },
          { hx: 0, hy: -94, ax: 2, ay: -12.5, ft: 50, gx: 110, gy: -300, gz: 24, d: 300, label: 'Land softly' }] }
    },
    {
      id: 'treadmill-run', name: 'Treadmill Run', muscle: 'Cardio', equipment: 'Treadmill', station: 'treadmill', difficulty: 'Beginner',
      primary: ['heart', 'quads', 'calves'], secondary: ['hamstrings', 'glutes', 'hip-flexors'],
      cues: ['Tall posture, eyes forward', 'Quick, light steps', 'Land under your hips', 'Relaxed arm swing'],
      mistakes: ['Overstriding and heel-slamming', 'Holding the handrails', 'Looking down at your feet'],
      alternatives: ['high-knees', 'jumping-jacks'],
      video: yt('treadmill running form tips'),
      anim: { props: ['treadmill'], ground: -9, loop: 'cycle', ease: 'linear', effort: 'cycle', count: 'cycle', dur: 175,
        phases: { cycle: 'Quick, light steps' },
        frames: [
          { t: 10, nk: -8, rth: 30, rsh: 2, lth: -22, lsh: -95, rua: -38, rfa: 50, lua: 38, lfa: 125, air: 0 },
          { rth: 0, rsh: -12, lth: 42, lsh: -42, rua: 0, rfa: 85, lua: 0, lfa: 85, air: 2 },
          { lth: 30, lsh: 2, rth: -22, rsh: -95, lua: -38, lfa: 50, rua: 38, rfa: 125, air: 0 },
          { lth: 0, lsh: -12, rth: 42, rsh: -42, lua: 0, lfa: 85, rua: 0, rfa: 85, air: 2 }] }
    },

    /* ---------------- Mobility ---------------- */
    {
      id: 'cat-cow', name: 'Cat-Cow', muscle: 'Mobility', equipment: 'Bodyweight', station: 'stretch', difficulty: 'Beginner',
      primary: ['lower-back', 'abs'], secondary: ['traps'],
      cues: ['Hands under shoulders, knees under hips', 'Exhale: round the spine up (cat)', 'Inhale: drop the belly, lift the chest (cow)', 'Move with your breath'],
      mistakes: ['Only moving the neck', 'Rushing through the range', 'Shifting weight back onto the knees'],
      alternatives: ['childs-pose', 'bird-dog'],
      video: yt('cat cow stretch tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'stretch', dur: 1700, hold: [500, 500],
        phases: { out: 'Cat – round & exhale', back: 'Cow – arch & inhale', end: 'Hold the cat', start: 'Hold the cow' },
        frames: [
          { hx: -14.4, hy: -46.1, t: 88, sp: -28, nk: -32, gx: 32, gy: -5.5, gz: 12, ax: -54, ay: -8, az: 8, ft: -70 },
          { t: 62, sp: 32, nk: 30, hy: -47.5 }] }
    },
    {
      id: 'childs-pose', name: 'Child\'s Pose', muscle: 'Mobility', equipment: 'Bodyweight', station: 'stretch', difficulty: 'Beginner',
      primary: ['lower-back', 'lats'], secondary: ['glutes', 'delts'],
      cues: ['Knees wide, big toes touching', 'Sit hips back toward heels', 'Reach arms long in front', 'Breathe into your back'],
      mistakes: ['Hips hovering high', 'Shrugging the shoulders', 'Holding the breath'],
      alternatives: ['cat-cow', 'downward-dog'],
      video: yt('childs pose stretch tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'stretch', dur: 2000,
        phases: { out: 'Inhale – lengthen', back: 'Exhale – sink back' },
        frames: [
          { hx: -36, hy: -28, t: 100, sp: 8, nk: 12, ax: -42, ay: -9, az: 10, ft: -75, gx: 74, gy: -5.5, gz: 16 },
          { hx: -37, hy: -27, t: 103, gx: 76 }] }
    },
    {
      id: 'downward-dog', name: 'Downward Dog', muscle: 'Mobility', equipment: 'Bodyweight', station: 'stretch', difficulty: 'Beginner',
      primary: ['hamstrings', 'calves'], secondary: ['delts', 'lats'],
      cues: ['Hips high, chest toward thighs', 'Press the floor away', 'Heels reach toward the floor', 'Bend knees if hamstrings are tight'],
      mistakes: ['Rounding the back to get heels down', 'Shoulders hunched to the ears', 'Hands too close to the feet'],
      alternatives: ['hamstring-stretch', 'childs-pose'],
      video: yt('downward dog stretch tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'stretch', dur: 1800,
        phases: { out: 'Hips up & back', back: 'Breathe', cycle: 'Pedal the heels' },
        frames: [
          { hx: -8, hy: -76, t: 133, nk: 14, ax: -46, ay: AY, az: 9, ft: 90, gx: 67, gy: -5.5, gz: 14 },
          { hx: -10, hy: -78.5, t: 136 }] }
    },
    {
      id: 'hip-flexor-stretch', name: 'Kneeling Hip Flexor Stretch', muscle: 'Mobility', equipment: 'Bodyweight', station: 'stretch', difficulty: 'Beginner',
      primary: ['hip-flexors'], secondary: ['quads', 'abs'],
      cues: ['Half-kneel, back knee padded', 'Tuck the pelvis, squeeze the back glute', 'Shift hips forward gently', 'Reach arms overhead to deepen'],
      mistakes: ['Arching the lower back', 'Front knee collapsing inward', 'Lunging too far forward'],
      alternatives: ['lunge', 'hamstring-stretch'],
      video: yt('kneeling hip flexor stretch tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'stretch', dur: 1600, hold: [400, 900],
        phases: { out: 'Shift hips forward', back: 'Ease back', end: 'Hold & breathe' },
        frames: [
          { hx: -2, hy: -48, t: 0, nk: 0, rax: 34, ray: AY, lax: -34, lay: -8, lft: -75, az: 9, gx: 4, gy: -300, gz: 12 },
          { hx: 8, hy: -46, t: -6, nk: -4, gx: 8 }] }
    },
    {
      id: 'hamstring-stretch', name: 'Standing Hamstring Stretch', muscle: 'Mobility', equipment: 'Bodyweight', station: 'stretch', difficulty: 'Beginner',
      primary: ['hamstrings'], secondary: ['lower-back', 'calves'],
      cues: ['Soft knees, hinge at the hips', 'Let the arms hang toward the floor', 'Relax the neck', 'Roll up slowly'],
      mistakes: ['Bouncing to reach lower', 'Locking the knees hard', 'Coming up too fast'],
      alternatives: ['downward-dog', 'romanian-deadlift'],
      video: yt('standing hamstring stretch tutorial'),
      anim: { anchor: 'world', props: ['mat'], effort: 'stretch', dur: 1500, hold: [600, 1600],
        phases: { out: 'Fold forward', back: 'Roll up slowly', end: 'Hang & breathe', start: 'Stand tall' },
        frames: [
          { hx: 0, hy: ST, t: 0, ax: 2, ay: AY, az: 8, gx: 4, gy: -40, gz: 12 },
          { hx: -14, hy: -84, t: 105, sp: 18, nk: 25, gx: 14, gy: -8 }] }
    }
  ];

  const STATIONS = [
    { id: 'rack', name: 'Squat Rack', icon: '🏋️', demo: 'back-squat' },
    { id: 'bench', name: 'Bench Press', icon: '🛏️', demo: 'bench-press' },
    { id: 'platform', name: 'Deadlift Platform', icon: '⬛', demo: 'deadlift' },
    { id: 'pullup', name: 'Pull-Up Station', icon: '🧗', demo: 'pull-up' },
    { id: 'cable', name: 'Cable Machine', icon: '🔗', demo: 'lat-pulldown' },
    { id: 'dumbbells', name: 'Dumbbell Rack', icon: '💪', demo: 'bicep-curl' },
    { id: 'kettlebells', name: 'Kettlebell Corner', icon: '🔔', demo: 'kb-swing' },
    { id: 'mats', name: 'Mat Area', icon: '🧘', demo: 'push-up' },
    { id: 'treadmill', name: 'Treadmill', icon: '🏃', demo: 'treadmill-run' },
    { id: 'stretch', name: 'Stretch Zone', icon: '🤸', demo: 'downward-dog' }
  ];

  const CATEGORIES = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Glutes', 'Cardio', 'Mobility'];

  window.EXERCISES = EXERCISES;
  window.STATIONS = STATIONS;
  window.EXERCISE_CATEGORIES = CATEGORIES;
  window.exerciseById = (id) => EXERCISES.find((e) => e.id === id);
})();
