const ImageKit = require("@imagekit/nodejs");
const path = require("path");
const env = require('../config/env');
const User = require('../models/user.model');
const AppError = require('../utils/appError');
const { fileTypeFromBuffer } = require('../utils/fileType');
const { takeDemoRoom, giveDemoRoomBack } = require('./demoRoom.service');

if (
    !env.IMAGE_KIT_PUBLIC_KEY ||
    !env.IMAGE_KIT_PRIVATE_KEY ||
    !env.IMAGE_KIT_URL_ENDPOINT
) {
    throw new Error("ImageKit configuration missing");
}

const imagekitClient = new ImageKit({
    publicKey: env.IMAGE_KIT_PUBLIC_KEY,
    privateKey: env.IMAGE_KIT_PRIVATE_KEY,
    urlEndpoint: env.IMAGE_KIT_URL_ENDPOINT
});

const DEMO_ROOT = '/demo';

// Holds every file of a demo account, so all of them can go with the account.
const demoFolder = (userId) => `${DEMO_ROOT}/${userId}`;

// A visitor waits for the clean-up, so a request of it is one short try and
// not the three long ones of the library. The "timeout" of the library is not
// enough: it ends with the first letter of an answer, the signal with the last.
const shortTry = () => ({ maxRetries: 0, signal: AbortSignal.timeout(5000) });

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Some routes believe the browser when it says that a cover is an image. An
// artist was approved by an admin, but a demo visitor can be anybody, and an
// image gets a public address. So here the content of the file counts. The
// answer is the ending that belongs to it.
const checkImage = async (fileBuffer) => {
    const type = await fileTypeFromBuffer(fileBuffer);
    if (!IMAGE_TYPES.includes(type?.mime)) {
        throw new AppError('Only JPEG, PNG and WebP images are allowed', 400);
    }
    return type.ext;
};

const findOwner = async (ownerId) => {
    const owner = await User.findById(ownerId).select('isDemo').lean();
    if (!owner) throw new AppError('This account no longer exists', 401);
    return owner;
};

const sendDemoFile = async (file, ownerId, places) => {
    await takeDemoRoom(ownerId, places);

    try {
        return await imagekitClient.files.upload(file);
    } catch (error) {
        // ImageKit refused the file, so its place is free again. An error
        // without a status, for example a timeout, does not tell whether the
        // file is stored.
        if (error.status) await giveDemoRoomBack(ownerId, places || 1);
        throw error;
    }
};

// ownerId: the user the file belongs to. This is the only place that decides
// about the folder and counts the files of the demo.
// A private file only opens with a signed link, see getSignedFileUrl.
// places: a song asks for the place of its cover too (2), so it is not stored
// when the cover has no room. The cover then asks for none (0).
async function uploadFile(
    fileBuffer,
    fileName,
    folder,
    { ownerId, isPrivate = false, places = 1 } = {}
) {

    if (!fileBuffer)
        throw new Error("Missing file");

    const isDemo = ownerId && (await findOwner(ownerId)).isDemo;

    let safeName = path
        .basename(fileName)
        .replace(/[^a-zA-Z0-9._-]/g, "_");

    // A private file is a song. Its content was checked before it came here.
    if (isDemo && !isPrivate) {
        // With "page.html" a web page that begins like an image would get a
        // public address as a page.
        const ending = await checkImage(fileBuffer);
        safeName = `${path.parse(safeName).name}.${ending}`;
    }

    const newFile = {

        file: fileBuffer.toString("base64"),

        fileName: `${Date.now()}_${safeName}`,

        folder: isDemo ? `${demoFolder(ownerId)}/${folder}` : folder,

        isPrivateFile: isPrivate
    };

    const result = isDemo
        ? await sendDemoFile(newFile, ownerId, places)
        : await imagekitClient.files.upload(newFile);

    // A demo account can be deleted while its file is on the way. Then nothing
    // may be saved for it any more.
    if (isDemo) await findOwner(ownerId);

    return {

        fileId: result.fileId,

        filePath: result.filePath,

        url: result.url,

        fileSize: result.size

    };

}

// The folders of the demo accounts, the oldest first. The name is the user ID.
function listDemoFolders() {

    return imagekitClient.assets.list(
        { type: 'folder', path: DEMO_ROOT, sort: 'ASC_CREATED', limit: 100 },
        shortTry()
    );

}

// Deletes the folder of a demo account with all its files.
async function deleteDemoFolder(userId) {

    try {
        await imagekitClient.folders.delete({ folderPath: demoFolder(userId) }, shortTry());
    } catch (error) {
        // 404: there is no such folder, so there is nothing left to do.
        if (error.status !== 404) throw error;
    }

}

const HOUR_SECONDS = 60 * 60;

/**
 * A link that opens a private file for one to two hours, straight from the
 * CDN. It ends on a full hour, so all links of the same hour are equal and
 * the browser can use the copy it already has when a song is played again.
 */
function getSignedFileUrl(filePath) {

    if (!filePath)
        throw new Error("Missing filePath");

    const now = Math.floor(Date.now() / 1000);
    const expiresAt = (Math.floor(now / HOUR_SECONDS) + 2) * HOUR_SECONDS;

    return imagekitClient.helper.buildSrc({
        urlEndpoint: env.IMAGE_KIT_URL_ENDPOINT,
        src: filePath,
        signed: true,
        expiresIn: expiresAt - now
    });

}

module.exports = {

    uploadFile,

    listDemoFolders,

    deleteDemoFolder,

    getSignedFileUrl,

    imagekitClient

};