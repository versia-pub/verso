/**
 * The composer's placeholder texts, one picked at random for each composer.
 * @module
 */

const splashes = [
    "What's on your mind?",
    "What's happening?",
    "Meow meow meow meow meow",
    "Just arrived at Luna Nova Academy",
    "I'm a little teapot, short and stout",
    "Hey, you. You're finally awake. You were trying to cross the border, right?",
    "Aren't you a little short for a stormtrooper?",
    "I'm a leaf on the wind. Watch how I soar.",
    "I am Groot.",
    "Hello everybody, my name is Markiplier",
    "I'm Commander Shepard, and this is my favorite website on the Citadel",
    "I'm sorry, Dave. I'm afraid I can't do that.",
    "I am the Senate",
    "Check out my geek code!",
    "You've got mail!",
    "Dude, Where's My Potato?",
    "eau de potato",
    "The bee's knees!",
    "12 herbs and spices!",
    "Ceci n'est pas une post!",
    "sqrt(-1) love you!",
    "A goblin army is approaching from the west!",
    "git gud!",
    "Must have been the wind..",
    "I am the milkman, my milk is delicious.",
    "It's not out of the question, that you might have a very minor case, of serious brain damage",
    "I died",
    "Remember, switching to your secondary is faster than reloading!",
    "I am going to test in production",
    "War... war never changes.",
    "Finish him!",
    "I'll be back.",
    "It's dangerous to post alone! Take this.",
    "I used to be a poster like you, then I took an arrow to the knee.",
    "All your post are belong to us.",
    "Houston, we have a problem.",
    "Hello there.",
    "Just one more post bro",
    "I am the one who knocks.",
    "You've lost the game!",
] as const;

/** One of the placeholder texts. `random` returns a number in [0, 1). */
export const pickSplash = (random: () => number = Math.random): string =>
    splashes[Math.floor(random() * splashes.length)];
