/* Exercise library: cues, YouTube tutorial searches, gym station, and animation keyframes.
   Pose angles are in degrees. Torso "t": 0 = upright, + = leaning toward +x.
   Limbs: 0 = pointing straight down, + = rotated toward +x, 180 = straight up.
   ua/fa = upper arm / forearm, th/sh = thigh / shin. Prefix l/r for one side; bare = both sides. */
(function () {
  const yt = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);

  const EXERCISES = [
    {
      id: 'back-squat', name: 'Barbell Back Squat', muscle: 'Legs', equipment: 'Barbell', station: 'rack',
      cues: ['Bar on upper traps, brace your core', 'Sit hips back and down', 'Knees track over toes', 'Drive up through mid-foot'],
      video: yt('barbell back squat proper form tutorial'),
      anim: { props: ['barbell-back'], dur: 1100, frames: [
        { t: 5, ua: -45, fa: 170, th: 0, sh: 0 },
        { t: 40, ua: -20, fa: 190, th: 80, sh: -30 } ] }
    },
    {
      id: 'overhead-press', name: 'Overhead Press', muscle: 'Shoulders', equipment: 'Barbell', station: 'rack',
      cues: ['Bar rests on front delts', 'Squeeze glutes, ribs down', 'Press straight up, head through at top', 'Lower under control'],
      video: yt('barbell overhead press proper form tutorial'),
      anim: { props: ['barbell-hands'], dur: 900, frames: [
        { t: 0, ua: 15, fa: 175, th: 0, sh: 0 },
        { t: 0, ua: 178, fa: 180, th: 0, sh: 0 } ] }
    },
    {
      id: 'deadlift', name: 'Deadlift', muscle: 'Back / Hamstrings', equipment: 'Barbell', station: 'platform',
      cues: ['Bar over mid-foot', 'Hinge, flat back, chest up', 'Push the floor away', 'Lock out with glutes, not lower back'],
      video: yt('conventional deadlift proper form tutorial'),
      anim: { props: ['barbell-hands'], dur: 1200, frames: [
        { t: 0, ua: 0, fa: 0, th: 0, sh: 0 },
        { t: 55, ua: 0, fa: 0, th: 70, sh: -15 } ] }
    },
    {
      id: 'barbell-row', name: 'Bent-Over Row', muscle: 'Back', equipment: 'Barbell', station: 'platform',
      cues: ['Hinge to ~45°, soft knees', 'Pull bar to lower ribs', 'Lead with elbows', 'Keep torso still'],
      video: yt('barbell bent over row proper form tutorial'),
      anim: { props: ['barbell-hands'], dur: 900, frames: [
        { t: 70, ua: 0, fa: 0, th: 20, sh: -5 },
        { t: 70, ua: -45, fa: 15, th: 20, sh: -5 } ] }
    },
    {
      id: 'bench-press', name: 'Bench Press', muscle: 'Chest', equipment: 'Barbell', station: 'bench',
      cues: ['Shoulder blades pinched, slight arch', 'Feet planted', 'Lower to lower chest', 'Press up and slightly back'],
      video: yt('barbell bench press proper form tutorial'),
      anim: { anchor: 'none', props: ['bench', 'barbell-hands'], dur: 1000, frames: [
        { hx: 20, hy: -43.5, t: -90, ua: 180, fa: 180, th: 85, sh: 0 },
        { hx: 20, hy: -43.5, t: -90, ua: 75, fa: 180, th: 85, sh: 0 } ] }
    },
    {
      id: 'push-up', name: 'Push-Up', muscle: 'Chest', equipment: 'Bodyweight', station: 'mats',
      cues: ['Hands under shoulders', 'Body in one straight line', 'Elbows ~45° from body', 'Chest to just above floor'],
      video: yt('push up proper form tutorial'),
      anim: { dur: 800, frames: [
        { hx: 0, t: 65, ua: 0, fa: 0, th: -65, sh: -65 },
        { hx: 6, t: 80, ua: -75, fa: 54, th: -80, sh: -80 } ] }
    },
    {
      id: 'pull-up', name: 'Pull-Up', muscle: 'Back', equipment: 'Pull-up bar', station: 'pullup',
      cues: ['Full hang, shoulders engaged', 'Drive elbows down to ribs', 'Chin over the bar', 'Lower all the way down'],
      video: yt('pull up proper form tutorial'),
      anim: { anchor: 'none', props: ['pullbar'], dur: 1000, frames: [
        { hx: 0, hy: -84, t: 0, ua: 180, fa: 180, th: 20, sh: -40 },
        { hx: -15.5, hy: -127, t: -10, ua: 60, fa: 180, th: 25, sh: -45 } ] }
    },
    {
      id: 'lat-pulldown', name: 'Lat Pulldown', muscle: 'Back', equipment: 'Cable', station: 'cable',
      cues: ['Thighs locked under pads', 'Slight lean back', 'Pull bar to upper chest', 'Control it back up'],
      video: yt('lat pulldown proper form tutorial'),
      anim: { props: ['cable-high'], dur: 1000, frames: [
        { t: -8, ua: 175, fa: 178, th: 0, sh: 0 },
        { t: -15, ua: 40, fa: 175, th: 0, sh: 0 } ] }
    },
    {
      id: 'tricep-pushdown', name: 'Tricep Pushdown', muscle: 'Arms', equipment: 'Cable', station: 'cable',
      cues: ['Elbows pinned to sides', 'Push down to full lockout', 'Squeeze triceps', 'Slow on the way up'],
      video: yt('cable tricep pushdown proper form tutorial'),
      anim: { props: ['cable-high'], dur: 800, frames: [
        { t: 10, ua: -5, fa: 120, th: 0, sh: 0 },
        { t: 10, ua: -5, fa: 5, th: 0, sh: 0 } ] }
    },
    {
      id: 'bicep-curl', name: 'Dumbbell Curl', muscle: 'Arms', equipment: 'Dumbbells', station: 'dumbbells',
      cues: ['Elbows stay at your sides', 'Curl without swinging', 'Squeeze at the top', 'Lower slowly'],
      video: yt('dumbbell bicep curl proper form tutorial'),
      anim: { props: ['dumbbell'], dur: 800, frames: [
        { t: 0, ua: 0, fa: 0, th: 0, sh: 0 },
        { t: 0, ua: 8, fa: 150, th: 0, sh: 0 } ] }
    },
    {
      id: 'lunge', name: 'Dumbbell Lunge', muscle: 'Legs', equipment: 'Dumbbells', station: 'dumbbells',
      cues: ['Step forward, torso tall', 'Back knee drops toward floor', 'Front knee over ankle', 'Push back to start'],
      video: yt('dumbbell lunge proper form tutorial'),
      anim: { props: ['dumbbell'], dur: 1000, frames: [
        { t: 0, ua: 0, fa: 0, rth: 0, rsh: 0, lth: 0, lsh: 0 },
        { t: 0, ua: 0, fa: 0, rth: 80, rsh: -5, lth: -15, lsh: -80 } ] }
    },
    {
      id: 'shoulder-press-db', name: 'Dumbbell Shoulder Press', muscle: 'Shoulders', equipment: 'Dumbbells', station: 'dumbbells',
      cues: ['Dumbbells at ear height', 'Brace, don\'t arch', 'Press up and slightly in', 'Lower to start'],
      video: yt('dumbbell shoulder press proper form tutorial'),
      anim: { props: ['dumbbell'], dur: 900, frames: [
        { t: 0, ua: 20, fa: 172, th: 0, sh: 0 },
        { t: 0, ua: 178, fa: 180, th: 0, sh: 0 } ] }
    },
    {
      id: 'kb-swing', name: 'Kettlebell Swing', muscle: 'Glutes / Hamstrings', equipment: 'Kettlebell', station: 'kettlebells',
      cues: ['Hike the bell back like a football', 'Snap hips forward', 'Arms are just ropes', 'Bell floats to chest height'],
      video: yt('kettlebell swing proper form tutorial'),
      anim: { props: ['kettlebell'], dur: 900, frames: [
        { t: 60, ua: -15, fa: -15, th: 35, sh: -10 },
        { t: 0, ua: 90, fa: 90, th: 0, sh: 0 } ] }
    },
    {
      id: 'goblet-squat', name: 'Goblet Squat', muscle: 'Legs', equipment: 'Kettlebell', station: 'kettlebells',
      cues: ['Hold bell at chest', 'Elbows inside knees at bottom', 'Chest stays up', 'Stand tall'],
      video: yt('goblet squat proper form tutorial'),
      anim: { props: ['kettlebell'], dur: 1100, frames: [
        { t: 0, ua: 20, fa: 160, th: 0, sh: 0 },
        { t: 25, ua: 40, fa: 175, th: 85, sh: -32 } ] }
    },
    {
      id: 'plank', name: 'Plank', muscle: 'Core', equipment: 'Bodyweight', station: 'mats',
      cues: ['Elbows under shoulders', 'Squeeze glutes and quads', 'Don\'t let hips sag', 'Breathe and hold'],
      video: yt('plank proper form tutorial'),
      anim: { dur: 1500, frames: [
        { t: 78, ua: 0, fa: 90, th: -77, sh: -77 },
        { t: 79, ua: 0, fa: 90, th: -78, sh: -78 } ] }
    },
    {
      id: 'glute-bridge', name: 'Glute Bridge', muscle: 'Glutes', equipment: 'Bodyweight', station: 'mats',
      cues: ['Feet flat, hip-width', 'Drive through heels', 'Squeeze glutes at top', 'Ribs down, no back arch'],
      video: yt('glute bridge proper form tutorial'),
      anim: { dur: 900, frames: [
        { t: -90, ua: 90, fa: 90, th: 150, sh: 20 },
        { t: -75, ua: 105, fa: 95, th: 110, sh: -12 } ] }
    },
    {
      id: 'jumping-jacks', name: 'Jumping Jacks', muscle: 'Cardio', equipment: 'Bodyweight', station: 'mats',
      cues: ['Land softly on balls of feet', 'Arms fully overhead', 'Keep a steady rhythm', 'Breathe!'],
      video: yt('jumping jacks proper form'),
      anim: { view: 'front', dur: 380, frames: [
        { t: 0, rua: 15, rfa: 15, lua: -15, lfa: -15, rth: 5, rsh: 5, lth: -5, lsh: -5 },
        { t: 0, rua: 165, rfa: 170, lua: -165, lfa: -170, rth: 20, rsh: 20, lth: -20, lsh: -20 } ] }
    },
    {
      id: 'treadmill-run', name: 'Treadmill Run', muscle: 'Cardio', equipment: 'Treadmill', station: 'treadmill',
      cues: ['Tall posture, eyes forward', 'Quick, light steps', 'Land under your hips', 'Relaxed arm swing'],
      video: yt('treadmill running form tips'),
      anim: { props: ['treadmill'], loop: 'cycle', ease: 'linear', dur: 170, frames: [
        { t: 10, rth: 35, rsh: -5, lth: -25, lsh: -80, rua: -35, rfa: 40, lua: 35, lfa: 130 },
        { t: 10, rth: 0, rsh: -10, lth: 30, lsh: -60, rua: 0, rfa: 85, lua: 0, lfa: 85 },
        { t: 10, lth: 35, lsh: -5, rth: -25, rsh: -80, lua: -35, lfa: 40, rua: 35, rfa: 130 },
        { t: 10, lth: 0, lsh: -10, rth: 30, rsh: -60, lua: 0, lfa: 85, rua: 0, rfa: 85 } ] }
    }
  ];

  const STATIONS = [
    { id: 'rack', name: 'Squat Rack', icon: '🏋️' },
    { id: 'bench', name: 'Bench Press', icon: '🛏️' },
    { id: 'platform', name: 'Deadlift Platform', icon: '⬛' },
    { id: 'pullup', name: 'Pull-Up Station', icon: '🧗' },
    { id: 'cable', name: 'Cable Machine', icon: '🔗' },
    { id: 'dumbbells', name: 'Dumbbell Rack', icon: '💪' },
    { id: 'kettlebells', name: 'Kettlebell Corner', icon: '🔔' },
    { id: 'mats', name: 'Mat Area', icon: '🧘' },
    { id: 'treadmill', name: 'Treadmill', icon: '🏃' }
  ];

  window.EXERCISES = EXERCISES;
  window.STATIONS = STATIONS;
  window.exerciseById = (id) => EXERCISES.find((e) => e.id === id);
})();
