const { SoundCloudClient } = require('soundcloud-core');

class SoundCloudService {
    constructor() {
        this.client = new SoundCloudClient();
        this.preferOfficial = process.env.SOUNDCLOUD_OFFICIAL_ONLY === 'true';
        this.cache = new Map();
        this.cacheTTL = parseInt(process.env.SOUNDCLOUD_CACHE_TTL || '900') * 1000; // 15 min
    }

    /**
     * Get playlist from SoundCloud
     * @param {string} url - SoundCloud playlist URL
     * @param {boolean} forceOfficial - Force Widget API usage
     * @returns {Promise<Object>} Playlist data
     */
    async getPlaylist(url, forceOfficial = false) {
        // Check cache
        const cached = this.getFromCache(url);
        if (cached) {
            console.log(`[SoundCloud] Cache hit for ${url}`);
            return cached;
        }

        const useOfficial = this.preferOfficial || forceOfficial;

        try {
            let result;
            if (useOfficial) {
                result = await this.getPlaylistViaWidget(url);
            } else {
                try {
                    result = await this.getPlaylistUnofficial(url);
                } catch (unofficialError) {
                    console.warn('[SoundCloud] Unofficial API failed, falling back to Widget API:', unofficialError.message);
                    result = await this.getPlaylistViaWidget(url);
                }
            }

            this.setCache(url, result);
            return result;

        } catch (error) {
            console.error('[SoundCloud] Failed to fetch playlist:', error);
            throw new Error(`Unable to fetch SoundCloud playlist: ${error.message}`);
        }
    }

    /**
     * Method 1: soundcloud-core (unofficial)
     */
    async getPlaylistUnofficial(url) {
        console.log(`[SoundCloud] Fetching via soundcloud-core: ${url}`);

        const playlist = await this.client.getPlaylist({
            url,
            limit: 'max'
        });

        return {
            method: 'unofficial',
            platform: 'soundcloud',
            id: this.extractPlaylistId(url),
            externalId: this.extractPlaylistId(url),
            name: playlist.title,
            description: playlist.description || '',
            imageUrl: playlist.artwork_url || (playlist.tracks[0]?.artwork_url) || null,
            trackCount: playlist.trackCount,
            author: playlist.user?.username || 'Unknown',
            permalink: playlist.permalink_url,
            tracks: playlist.tracks.map((track, index) => ({
                position: index + 1,
                title: track.title,
                artist: track.user?.username || 'Unknown',
                duration: track.duration,
                artworkUrl: track.artwork_url?.replace('-large', '-t500x500') || null,
                permalinkUrl: track.permalink_url,
                genre: track.genre || null,
                createdAt: track.created_at,
                platform: 'soundcloud',
                externalId: String(track.id)
            }))
        };
    }

    /**
     * Method 2: Widget/oEmbed API (official)
     */
    async getPlaylistViaWidget(url) {
        console.log(`[SoundCloud] Fetching via oEmbed API: ${url}`);

        const oembedUrl = new URL('https://soundcloud.com/oembed');
        oembedUrl.searchParams.set('url', url);
        oembedUrl.searchParams.set('format', 'json');
        oembedUrl.searchParams.set('maxwidth', '800');
        oembedUrl.searchParams.set('maxheight', '600');

        const response = await fetch(oembedUrl.toString());

        if (!response.ok) {
            throw new Error(`oEmbed API error: ${response.status} ${response.statusText}`);
        }

        const data = await response.json();

        return {
            method: 'widget',
            platform: 'soundcloud',
            id: this.extractPlaylistId(url),
            externalId: this.extractPlaylistId(url),
            name: data.title,
            description: data.description || '',
            imageUrl: data.thumbnail_url,
            author: data.author_name,
            embedHtml: data.html,
            permalink: url,
            requiresFrontendExtraction: true
        };
    }

    /**
     * Get single track metadata
     */
    async getTrack(url) {
        const cached = this.getFromCache(url);
        if (cached) return cached;

        try {
            const track = await this.client.getMetaData({ url });

            const result = {
                platform: 'soundcloud',
                externalId: String(track.id),
                title: track.title,
                artist: track.user?.username || 'Unknown',
                duration: track.duration,
                artworkUrl: track.artwork_url?.replace('-large', '-t500x500') || null,
                permalinkUrl: track.permalink_url,
                genre: track.genre || null,
                createdAt: track.created_at
            };

            this.setCache(url, result);
            return result;

        } catch (error) {
            throw new Error(`Unable to fetch SoundCloud track: ${error.message}`);
        }
    }

    /**
     * Extract playlist ID from URL
     */
    extractPlaylistId(url) {
        const match = url.match(/soundcloud\.com\/([^\/]+)\/sets\/([^\/\?]+)/);
        if (match) {
            return `${match[1]}_${match[2]}`;
        }
        return url;
    }

    /**
     * Cache management
     */
    getFromCache(key) {
        const cached = this.cache.get(key);
        if (!cached) return null;

        const now = Date.now();
        if (now - cached.timestamp > this.cacheTTL) {
            this.cache.delete(key);
            return null;
        }

        return cached.data;
    }

    setCache(key, data) {
        this.cache.set(key, {
            data,
            timestamp: Date.now()
        });
    }

    clearCache() {
        this.cache.clear();
    }
}

module.exports = new SoundCloudService();
