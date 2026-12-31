const ImageKit = require("@imagekit/nodejs");
const path = require("path");
const env = require('../config/env');
const User = require('../models/user.model');
const AppError = require('../utils/appError');
const { fileTypeFromBuffer } = require('../utils/fileType');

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

// Holds every file of a demo account, so all of them can go with the account.
const demoFolder = (userId) => `/demo/${userId}`;

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Some routes believe the browser when it says that a cover is an image. An
// artist was approved by an admin, but a demo visitor can be anybody, and an
// image gets a public address. So here the content of the file counts.
const checkImage = async (fileBuffer) => {
    const type = await fileTypeFromBuffer(fileBuffer);
    if (!IMAGE_TYPES.includes(type?.mime)) {
        throw new AppError('Only JPEG, PNG and WebP images are allowed', 400);
    }
};

// ownerId: the user the file belongs to. This is the only place that decides
// about the folder.
// A private file only opens with a signed link, see getSignedFileUrl.
async function uploadFile(
    fileBuffer,
    fileName,
    folder,
    { ownerId, isPrivate = false } = {}
) {

    if (!fileBuffer)
        throw new Error("Missing file");

    const isDemo = ownerId && await User.exists({ _id: ownerId, isDemo: true });
    // A private file is a song. Its content was checked before it came here.
    if (isDemo && !isPrivate) await checkImage(fileBuffer);

    const safeName = path
        .basename(fileName)
        .replace(/[^a-zA-Z0-9._-]/g, "_");

    const result = await imagekitClient.files.upload({

        file: fileBuffer.toString("base64"),

        fileName: `${Date.now()}_${safeName}`,

        folder: isDemo ? `${demoFolder(ownerId)}/${folder}` : folder,

        isPrivateFile: isPrivate
    });

    return {

        fileId: result.fileId,

        filePath: result.filePath,

        url: result.url,

        fileSize: result.size

    };

}

// Deletes the folder of a demo account with all its files. A visitor waits for
// it, so it is one short try and not the three long ones of the library.
async function deleteDemoFolder(userId) {

    try {
        await imagekitClient.folders.delete(
            { folderPath: demoFolder(userId) },
            { timeout: 5000, maxRetries: 0 }
        );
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

    deleteDemoFolder,

    getSignedFileUrl,

    imagekitClient

};