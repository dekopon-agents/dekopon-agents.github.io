// Each setup runs in the page with the live game and leaves it framed like one concept image.
export const SHOTS = {
    keyart: {
        width: 1774, height: 887,
        setup: game => {
            game.poseKeyArt();
        }
    },
    ...Object.fromEntries([["front", 0], ["three", 38], ["side", 90], ["back", 180]].map(([name, yaw]) => ["deke-" + name, {
        width: 444, height: 887, setup: new Function("game", "game.poseStudio({ yaw: " + yaw + " })")
    }]))
};
