const { fileHookTransform } = require('../fingerprint.config');

const source = { type: 'contents', id: 'expoConfig' };
const transform = ios => fileHookTransform(source, JSON.stringify({ ios }));

test('only the exempt declaration is omitted from the runtime fingerprint', () => {
  const declaration = { ITSAppUsesNonExemptEncryption: false };
  expect(transform({ infoPlist: declaration })).toBe(transform({}));
  const location = { UIBackgroundModes: ['location'] };
  expect(transform({ infoPlist: { ...declaration, ...location } })).toBe(transform({ infoPlist: location }));
  expect(transform({ infoPlist: location })).not.toBe(transform({}));
  expect(transform({ infoPlist: { ITSAppUsesNonExemptEncryption: true } })).not.toBe(transform({}));
});

test('other fingerprint sources pass through intact', () => {
  const bytes = Buffer.from([0, 1, 2]);
  expect(fileHookTransform({ type: 'file', filePath: 'image.png' }, bytes)).toBe(bytes);
  expect(fileHookTransform({ type: 'contents', id: 'other' }, 'abc')).toBe('abc');
});
