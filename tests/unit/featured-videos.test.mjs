import assert from 'node:assert/strict';
import test from 'node:test';
import { getFeaturedVideo } from '../../lib/featured-videos.js';

test('the revision video belongs only to the SAGEMMC BCA semester 3 Environmental Studies archive', () => {
  assert.equal(getFeaturedVideo('sagemmc', 'bca', 3, 'AEC-01')?.youtubeId, '7FxnAK4elhI');
  assert.equal(getFeaturedVideo('sagemmc', 'bca', '3', 'AEC-01')?.youtubeId, '7FxnAK4elhI');

  assert.equal(getFeaturedVideo('other', 'bca', 3, 'AEC-01'), null);
  assert.equal(getFeaturedVideo('sagemmc', 'bcom', 3, 'AEC-01'), null);
  assert.equal(getFeaturedVideo('sagemmc', 'bca', 2, 'AEC-01'), null);
  assert.equal(getFeaturedVideo('sagemmc', 'bca', 3, 'other'), null);
  assert.equal(getFeaturedVideo('sagemmc', 'bca', 3, null), null);
});
