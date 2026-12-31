const limits = require('../config/limits');
const AppError = require('../utils/appError');
const SharedRateLimitStore = require('../utils/sharedRateLimitStore');

/**
 * How many files the demo may store: a few for each account, and a total for
 * all of them together. Only a file that is stored counts, so storage.service.js
 * asks for the place right before it sends one.
 */
const ownStore = new SharedRateLimitStore('demo-upload');
ownStore.init(limits.demoUpload);
const totalStore = new SharedRateLimitStore('demo-upload-total');
totalStore.init(limits.demoUploadTotal);

const forEachPlace = (places, action) => Promise.all(Array.from({ length: places }, action));

const giveBack = (store, key, places) => forEachPlace(places, () => store.decrement(key));

// All of the places, or none of them.
const take = async (store, key, places, max) => {
    const counts = await forEachPlace(places, () => store.increment(key));
    const hasRoom = counts.every(({ totalHits }) => totalHits <= max);
    if (!hasRoom) await giveBack(store, key, places);
    return hasRoom;
};

const takeDemoRoom = async (userId, places) => {
    if (!await take(ownStore, userId, places, limits.demoUpload.max)) {
        throw new AppError(
            `The demo has room for ${limits.demoUpload.max} files. Create a free account to upload more.`,
            429
        );
    }

    if (!await take(totalStore, 'all', places, limits.demoUploadTotal.max)) {
        await giveBack(ownStore, userId, places);
        throw new AppError(
            'The demo has no more room for files today. Try again tomorrow, or create a free account.',
            429
        );
    }
};

const giveDemoRoomBack = (userId, places) => Promise.all([
    giveBack(ownStore, userId, places),
    giveBack(totalStore, 'all', places)
]);

module.exports = { takeDemoRoom, giveDemoRoomBack };
