const ImageKit = require("@imagekit/nodejs");
const path = require("path");
const env = require('../config/env');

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

// A private file only opens with a signed link, see getSignedFileUrl.
async function uploadFile(
    fileBuffer,
    fileName,
    folder = "ytmusic-clone",
    { isPrivate = false } = {}
) {

    if (!fileBuffer)
        throw new Error("Missing file");

    const safeName = path
        .basename(fileName)
        .replace(/[^a-zA-Z0-9._-]/g, "_");

    const result = await imagekitClient.files.upload({

        file: fileBuffer.toString("base64"),

        fileName: `${Date.now()}_${safeName}`,

        folder,

        isPrivateFile: isPrivate
    });

    return {

        fileId: result.fileId,

        filePath: result.filePath,

        url: result.url,

        fileSize: result.size

    };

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

    getSignedFileUrl,

    imagekitClient

};