const { choose, queryFor, cleanTitle } = require('../../src/services/youtubeMatch');

const track = (title, durationSec, artist = 'Daft Punk') => ({ title, artist, durationMs: durationSec * 1000 });
const result = (id, title, durationSec, channel = 'Someone') => ({ id, title, channel, durationSec });

describe('the query', () => {
    test.each([
        ['One More Time', 'Daft Punk One More Time'],
        ['Digital Love - Remastered 2011', 'Daft Punk Digital Love'],
        ['Around the World (2009 Remaster)', 'Daft Punk Around the World'],
        ['Get Lucky (feat. Pharrell Williams)', 'Daft Punk Get Lucky'],
        ['Strobe - Extended Mix', 'Daft Punk Strobe - Extended Mix'],
        ['Losing It - Fisher Remix', 'Daft Punk Losing It - Fisher Remix']
    ])('%s -> %s', (title, query) => {
        expect(queryFor({ title, artist: 'Daft Punk' })).toBe(query);
    });

    test('never empties a title', () => {
        expect(cleanTitle('(Remastered)')).toBe('(Remastered)');
    });
});

describe('the choice', () => {
    test('takes the closest length among the right versions', () => {
        const results = [
            result('video000001', 'Daft Punk - One More Time (Official Video)', 335),
            result('live0000001', 'Daft Punk - One More Time (Live 2007)', 320),
            result('audio000001', 'Daft Punk - One More Time', 321),
            result('lyrics00001', 'One More Time - lyrics', 318)
        ];
        const { match, reason } = choose(track('One More Time', 320), results);
        expect(reason).toBeNull();
        expect(match.id).toBe('audio000001');
    });

    test('prefers the official audio or a Topic channel when lengths are close', () => {
        const results = [
            result('upload00001', 'Daft Punk One More Time', 320),
            result('topic000001', 'One More Time', 322, 'Daft Punk - Topic')
        ];
        expect(choose(track('One More Time', 320), results).match.id).toBe('topic000001');
    });

    test('takes a remix when the track is that remix', () => {
        const results = [
            result('original001', 'Losing It', 250, 'Fisher'),
            result('remix000001', 'Losing It (Someone Remix)', 300)
        ];
        expect(choose(track('Losing It - Someone Remix', 301, 'Fisher'), results).match.id).toBe('remix000001');
    });

    test('a video of the same length but another song is not taken', () => {
        const results = [result('other000001', 'Harder Better Faster Stronger', 320, 'Daft Punk')];
        const { match, closest, reason } = choose(track('One More Time', 320), results);
        expect(match).toBeNull();
        expect(closest.id).toBe('other000001');
        expect(reason).toMatch(/same length and title/);
    });

    test('nothing close in length: the closest is given, for a check by hand', () => {
        const results = [
            result('video000001', 'One More Time (Official Video)', 380),
            result('long0000001', 'One More Time 1 hour', 3600)
        ];
        const { match, closest } = choose(track('One More Time', 320), results);
        expect(match).toBeNull();
        expect(closest.id).toBe('video000001');
    });

    test('accents and case do not matter', () => {
        const results = [result('accent00001', 'ÉPHÉMÈRE', 200, 'Zoé')];
        expect(choose(track('Éphémère', 200, 'Zoé'), results).match.id).toBe('accent00001');
    });

    test('without a length or a result, nothing is taken', () => {
        expect(choose({ title: 'x', artist: 'y', durationMs: null }, [result('aaaaaaaaaaa', 'x', 100)]))
            .toMatchObject({ match: null, reason: expect.stringMatching(/no length/) });
        expect(choose(track('x', 100), [])).toMatchObject({ match: null, closest: null, reason: expect.stringMatching(/nothing/) });
    });
});
