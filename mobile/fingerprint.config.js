// The Apple export declaration is store metadata. Keep installed preview builds
// compatible while still fingerprinting every other Info.plist setting.
module.exports = {
  fileHookTransform(source, chunk) {
    if (source.type !== 'contents' || source.id !== 'expoConfig') return chunk;
    const config = JSON.parse(chunk);
    const plist = config.ios?.infoPlist;
    if (plist?.ITSAppUsesNonExemptEncryption !== false) return chunk;
    delete plist.ITSAppUsesNonExemptEncryption;
    if (Object.keys(plist).length === 0) delete config.ios.infoPlist;
    return JSON.stringify(config);
  },
};
