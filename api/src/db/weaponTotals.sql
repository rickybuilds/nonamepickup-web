-- A placeholder can accompany an infection. Remove it only when doing so
-- restores this player's independent enemy total, with enough infections.
CREATE TEMP TABLE legacy_weapon_bins AS
-- Legacy TFCStats weapon bins include friendly fire. A full repeated log
-- has the same proportions. Require an integral and uniform copy count,
-- every bin present and independent player totals before splitting it.
WITH bins AS MATERIALIZED (
  SELECT s.match_id, s.player_key, e.weapon, s.kills, s.team_kills,
         sum(e.is_enemy_kill) AS enemy, sum(e.is_team_kill) AS friendly,
         count(*) AS n, w.kills AS recorded
  FROM main.match_player_stats s
  CROSS JOIN main.match_kill_events e ON e.match_id=s.match_id AND e.attacker_key=s.player_key
  LEFT JOIN main.match_player_weapons w ON w.match_id=s.match_id
    AND w.player_key=s.player_key AND w.weapon=e.weapon
  WHERE s.source='tfcstats' AND s.team_kills>0
  GROUP BY s.match_id,s.player_key,e.weapon
), validated AS (
  SELECT match_id,player_key,min(n/recorded) AS copies FROM bins
  GROUP BY match_id,player_key
  HAVING min(n/recorded)>=1 AND min(n/recorded)=max(n/recorded)
    AND count(recorded)=count(*) AND min(recorded)>0 AND max(n%recorded)=0
    AND sum(recorded)=kills+team_kills AND sum(enemy)=kills*min(n/recorded)
    AND sum(friendly)=team_kills*min(n/recorded)
    AND count(*)=(SELECT count(*) FROM main.match_player_weapons a
      WHERE a.match_id=bins.match_id AND a.player_key=bins.player_key)
), corrected AS MATERIALIZED (
  SELECT match_id,player_key,weapon,enemy/copies AS kills FROM bins JOIN validated USING(match_id,player_key)
  WHERE NOT EXISTS (SELECT 1 FROM bins b WHERE b.match_id=bins.match_id
    AND b.player_key=bins.player_key AND b.enemy%copies<>0)
)
SELECT * FROM corrected;
CREATE UNIQUE INDEX temp.legacy_bins_pk ON legacy_weapon_bins(match_id,player_key,weapon);

CREATE TEMP VIEW match_player_weapons AS
SELECT w.match_id,w.player_key,w.weapon,coalesce(c.kills,w.kills) AS kills,w.weapon_name,w.source
FROM main.match_player_weapons w LEFT JOIN legacy_weapon_bins c USING(match_id,player_key,weapon)
WHERE (c.kills IS NULL OR c.kills>0) AND NOT (
  w.weapon='weapon-0' AND w.kills>0 AND w.weapon_name IS 'none'
  AND EXISTS (
    SELECT 1 FROM main.match_player_weapons i
    WHERE i.match_id=w.match_id AND i.player_key=w.player_key
      AND i.weapon_name='infection' AND i.kills>=w.kills
  )
  AND EXISTS (
    SELECT 1 FROM main.match_player_stats s
    WHERE s.match_id=w.match_id AND s.player_key=w.player_key
      AND s.kills=(SELECT SUM(b.kills) FROM main.match_player_weapons b
        WHERE b.match_id=w.match_id AND b.player_key=w.player_key AND b.weapon<>w.weapon)
  )
);
