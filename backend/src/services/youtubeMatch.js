const { fold } = require('../utils/text');

/**
 * Choose, among YouTube search results, the video holding the same recording as a track:
 * - its length is close to the track's (a music video with a long intro is not taken)
 * - it is not another version (live, cover, remix...) unless the track's title says so
 * - most words of the track's title are in its title or channel name
 * The closest one by length wins; an "Official Audio" or a "Topic" channel (YouTube Music) is preferred.
 */

// words that make another recording; allowed when the track's own title has them
const OTHER_VERSIONS = [
    'live', 'cover', 'karaoke', 'instrumental', 'remix', 'nightcore', 'slowed', 'sped up', 'speed up',
    'reverb', '8d', 'acoustic', 'acapella', 'a cappella', 'extended', 'bass boosted', '1 hour', '10 hours',
    'loop', 'reaction', 'tutorial', 'lesson', 'piano version', 'remake', 'mashup'
];
// " - Remastered 2011", "(2009 Remaster)", "- Mono": dropped from the search, the length decides.
// A remix or an edit stays: it is another recording.
const VERSION_SUFFIX = /\s+-\s+[^-]*\b(remaster(ed)?|mono|stereo)\b.*$/i;
const REMASTER_PART = /\s*[([][^)\]]*\bremaster(ed)?\b[^)\]]*[)\]]/gi;
const FEATURING = /\s*[([]\s*(feat|ft|with)\.?\s[^)\]]*[)\]]/gi;

const MIN_TOLERANCE_SEC = 4;
const TOLERANCE_RATIO = 0.03;
const MIN_WORD_SHARE = 0.6;
const PREFERRED_BONUS_SEC = 3;

const words = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const phrase = (text) => ` ${words(text).join(' ')} `;
const has = (text, wanted) => phrase(text).includes(` ${wanted} `);

/** The title without what YouTube rarely writes: remaster years, featured artists */
function cleanTitle(title) {
    return title.replace(REMASTER_PART, '').replace(FEATURING, '').replace(VERSION_SUFFIX, '').trim() || title;
}

/** What is searched on YouTube for a track */
function queryFor({ title, artist }) {
    return `${artist ?? ''} ${cleanTitle(title)}`.trim();
}

const toleranceFor = (durationSec) => Math.max(MIN_TOLERANCE_SEC, durationSec * TOLERANCE_RATIO);

/**
 * @param {{title: string, artist: string|null, durationMs: number|null}} track
 * @param {Array<{id, title, channel, durationSec}>} results - in YouTube's order
 * @returns {{match: object|null, closest: object|null, reason: string|null}}
 *   closest: the result nearest by length, shown when nothing matches; reason: why nothing matches
 */
function choose(track, results) {
    if (!results.length) return { match: null, closest: null, reason: 'YouTube found nothing for this track' };
    const timed = results.filter((r) => r.durationSec);
    if (!track.durationMs) {
        return { match: null, closest: results[0], reason: 'This track has no length to compare with' };
    }
    const durationSec = track.durationMs / 1000;
    const gap = (r) => Math.abs(r.durationSec - durationSec);
    const closest = [...timed].sort((a, b) => gap(a) - gap(b))[0] ?? results[0];

    const ownTitle = phrase(track.title);
    const titleWords = [...new Set(words(cleanTitle(track.title)))];
    const sameVersion = (r) => OTHER_VERSIONS.every((w) => ownTitle.includes(` ${w} `) || !has(r.title, w));
    const sameTitle = (r) => {
        const theirs = new Set([...words(r.title), ...words(r.channel ?? '')]);
        return titleWords.filter((w) => theirs.has(w)).length >= Math.ceil(titleWords.length * MIN_WORD_SHARE);
    };
    const preferred = (r) => has(r.title, 'official audio') || / - topic$/i.test(r.channel ?? '');

    const candidates = timed.filter((r) => gap(r) <= toleranceFor(durationSec) && sameVersion(r) && sameTitle(r));
    if (!candidates.length) {
        return { match: null, closest, reason: 'No result has the same length and title' };
    }
    const score = (r) => gap(r) - (preferred(r) ? PREFERRED_BONUS_SEC : 0);
    const match = candidates.reduce((best, r) => (score(r) < score(best) ? r : best));
    return { match, closest, reason: null };
}

module.exports = { choose, queryFor, cleanTitle, toleranceFor };
