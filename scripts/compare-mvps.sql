-- Read-only MVP comparison against the configured ELO_DB (normally elo.db).
-- Run from the website checkout on the server:
--   sqlite3 -readonly -header -column /root/tfcbot/elo.db < scripts/compare-mvps.sql
-- CSV export:
--   sqlite3 -readonly -header -csv /root/tfcbot/elo.db < scripts/compare-mvps.sql > mvps.csv
-- Replace the database path if ELO_DB is configured differently.
--
-- Edit settings below: NULL = all match IDs; -1 = no row limit.
-- Example: SELECT 'LFRR4J', 100
--
-- match_round_mvps is shared by the Hampalyzer and NoName parser importers.
-- The NoName importer REPLACES older round MVPs for the same match. Historical
-- Hampalyzer winners cannot be recovered here once replaced. Attribute these
-- rows using match_stat_imports.source; unknown sources remain explicitly labeled.
-- Imported MVPs are shown by round, not recalculated from player statistics.
-- NN is the persisted game winner from matches.nn_mvp_* (not parser is_mvp).
-- TFCStats imports/URLs do not prove an MVP was saved. No dedicated TFCStats
-- MVP field or importer was found in the current website/bot repositories.
-- This query reads both MVP sources regardless of the canonical cutoff date.

WITH
settings(match_id, max_matches) AS (
    SELECT NULL, 100
),
selected_matches AS (
    SELECT m.*
    FROM matches m
    WHERE m.status = 'completed'
      AND ((SELECT match_id FROM settings) IS NULL
           OR m.match_id = (SELECT match_id FROM settings))
    ORDER BY m.created_at DESC, m.match_id
    LIMIT (SELECT max_matches FROM settings)
),
ordered_round_mvps AS (
    SELECT
        rm.match_id,
        'R' || rm.round_num || ': ' || COALESCE(
            NULLIF(TRIM(rm.mvp_display_name), ''),
            NULLIF(rm.mvp_player_key, ''),
            NULLIF(rm.steam_id, ''),
            '(missing identity)'
        ) || CASE
            WHEN NULLIF(rm.steam_id, '') IS NOT NULL
            THEN ' [' || rm.steam_id || ']'
            ELSE ''
        END AS winner
    FROM match_round_mvps rm
    JOIN selected_matches m ON m.match_id = rm.match_id
    ORDER BY rm.match_id, rm.round_num
),
round_mvps AS (
    SELECT match_id, GROUP_CONCAT(winner, ' | ') AS winners
    FROM ordered_round_mvps
    GROUP BY match_id
)
SELECT
    m.match_id,
    datetime(m.created_at, 'unixepoch') AS played_utc,
    m.map_name,
    COALESCE(NULLIF(i.source, ''), 'unknown') AS round_mvp_import_source,
    CASE WHEN LOWER(TRIM(i.source)) = 'hampalyzer'
         THEN COALESCE(r.winners, '(no saved MVP)')
         ELSE '(not preserved or source unconfirmed)'
    END AS hampalyzer_mvp,
    CASE WHEN LOWER(TRIM(i.source)) = 'noname'
         THEN COALESCE(r.winners, '(no saved MVP)')
         ELSE '(no confirmed NoName parser MVP)'
    END AS noname_parser_mvp,
    COALESCE(r.winners, '(no saved round MVP)') AS stored_round_mvps,
    CASE WHEN m.nn_mvp_status = 'available'
         THEN COALESCE(
             NULLIF(TRIM(m.nn_mvp_display_name), ''),
             NULLIF(m.nn_mvp_player_key, ''),
             NULLIF(m.nn_mvp_steam_id, ''),
             '(missing identity)'
         )
         ELSE '(unavailable or not computed)'
    END AS noname_game_mvp,
    m.nn_mvp_steam_id AS noname_steam_id,
    m.nn_mvp_status AS noname_status,
    m.nn_mvp_reason AS noname_reason,
    m.nn_mvp_final_score AS noname_raw_score,
    m.nn_mvp_display_score AS noname_display_score,
    m.nn_mvp_formula_version AS noname_formula,
    '(no separate stored MVP field found)' AS tfcstats_mvp,
    CASE WHEN t.match_id IS NOT NULL THEN 'yes' ELSE 'no' END AS tfcstats_import_record,
    m.hampalyzer_url,
    m.tfcstats_url
FROM selected_matches m
LEFT JOIN match_stat_imports i ON i.match_id = m.match_id
LEFT JOIN round_mvps r ON r.match_id = m.match_id
LEFT JOIN tfcstats_imports t ON t.match_id = m.match_id
ORDER BY m.created_at DESC, m.match_id;
