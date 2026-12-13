-- v2-34-teaser-playlist-url.sql
-- Sets the homepage teaser_video_url in site_config to the NTC 1.0 YouTube playlist
-- so web/src/js/teaser-reels.js renders the 9:16 3-card looping reels carousel.

update public.site_config
set teaser_video_url = 'https://youtube.com/playlist?list=PLAwq-0tI4Axs',
    updated_at = pg_catalog.now()
where id = true;
