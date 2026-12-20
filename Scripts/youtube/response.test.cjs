// Run with node Scripts/youtube/response.test.cjs. Synthetic protobuf only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = new vm.Script(fs.readFileSync(__dirname + '/response.js', 'utf8'));

function varint(n) {
  const bytes = [];
  while (n >= 128) {
    bytes.push((n & 127) | 128);
    n >>>= 7;
  }
  return Buffer.from([...bytes, n]);
}

function wrap(path, body) {
  return path.reduceRight((data, field) =>
    Buffer.concat([varint(field * 8 + 2), varint(data.length), data]), Buffer.from(body));
}

function replay(body) {
  const results = [];
  script.runInNewContext({
    $loon: 'Loon', $argument: {}, Uint8Array, ArrayBuffer, TextDecoder, TextEncoder,
    $request: {url: 'https://youtubei.googleapis.com/youtubei/v1/browse?alt=proto',
      method: 'POST', headers: {'User-Agent': 'com.google.ios.youtube/21'}},
    $response: {body: new Uint8Array(body), status: 200, headers: {'Content-Type': 'application/x-protobuf'}},
    $persistentStore: {read: () => null, write: () => true},
    $done: result => results.push(result)
  }, {timeout: 2500});
  assert.equal(results.length, 1);
  return Buffer.from(results[0]?.body ?? body);
}

const impression = 'https://www.youtube.com/pagead/adview?ai=fixture';
const command = url => wrap([325347951, 2, 169495254, 3, 1], url);
const card = (layout, model) => wrap([1, 50195462, 1, 153515154, 172660663, 1, 168777401],
  Buffer.concat([wrap([3, 172035250, 1], layout + '.eml-fe|fixture'), wrap([5], model)]));
const feed = (...cards) => wrap([10, 49399797, 32, 1, 6],
  Buffer.concat([...cards, wrap([2], 'continuation')]));
const regular = card('video_display_button_group_layout', wrap([1], impression));
const unrelated = card('ordinary', command('https://example.org/?link=' + impression));
const expected = feed(regular, unrelated);
for (const [layout, fields] of [
  ['video_display_carousel_button_group_layout', [33561652, 14, 7, 2, 8]],
  ['video_display_button_group_layout', [491441836, 19, 7, 2, 8]],
  ['full_width_portrait_image_layout', [478840678, 27, 5, 3]],
  ['unknown', [123456789, 42]]
]) {
  const ad = card(layout, wrap(fields, command(impression)));
  assert.deepEqual(replay(feed(regular, ad, unrelated)), expected, layout);
}
assert.deepEqual(replay(expected), expected);
console.log('YouTube display ad regression tests passed');
