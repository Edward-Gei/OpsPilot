-- MySQL 8.0。仅处理关联流程模板名称为 Docker-Run-Deploy 的工单模板。
-- 已有 EXECUTE_MODE 时覆盖原参数；没有时追加。最多 100 个参数的模板不会再追加。
-- 参数说明使用 UTF-8 十六进制，避免 SQL 客户端字符集设置导致中文乱码。
START TRANSACTION;

UPDATE ticket_template AS t
JOIN process_template AS p ON p.id = t.process_template_id
LEFT JOIN JSON_TABLE(
  t.params_schema,
  '$[*]' COLUMNS (
    position FOR ORDINALITY,
    param_name VARCHAR(64) PATH '$.name'
  )
) AS existing ON existing.param_name = 'EXECUTE_MODE'
SET t.params_schema = CASE
  WHEN existing.position IS NULL THEN JSON_ARRAY_APPEND(
    t.params_schema, '$',
    JSON_OBJECT(
      'name', 'EXECUTE_MODE',
      'label', 'EXECUTE_MODE',
      'source', 'user',
      'input_type', 'enum',
      'options', JSON_ARRAY('update', 'restart', 'stop', 'start'),
      'default', 'update',
      'required', TRUE,
      'description', CONVERT(0xE689A7E8A18CE6A8A1E5BC8F USING utf8mb4)
    )
  )
  ELSE JSON_SET(
    t.params_schema,
    CONCAT('$[', existing.position - 1, ']'),
    JSON_OBJECT(
      'name', 'EXECUTE_MODE',
      'label', 'EXECUTE_MODE',
      'source', 'user',
      'input_type', 'enum',
      'options', JSON_ARRAY('update', 'restart', 'stop', 'start'),
      'default', 'update',
      'required', TRUE,
      'description', CONVERT(0xE689A7E8A18CE6A8A1E5BC8F USING utf8mb4)
    )
  )
END
WHERE p.name = 'Docker-Run-Deploy'
  AND (existing.position IS NOT NULL OR JSON_LENGTH(t.params_schema) < 100);

SELECT ROW_COUNT() AS changed_template_count;

-- 核对每个目标模板的参数；description_utf8_ok 为 1 表示说明已正确存储。
-- 若 execute_mode 为 NULL，通常是原数组已有 100 项。
SELECT t.id, t.name,
       JSON_EXTRACT(t.params_schema, CONCAT('$[', existing.position - 1, ']')) AS execute_mode,
       HEX(JSON_UNQUOTE(JSON_EXTRACT(
         t.params_schema, CONCAT('$[', existing.position - 1, '].description')
       ))) = 'E689A7E8A18CE6A8A1E5BC8F' AS description_utf8_ok
FROM ticket_template AS t
JOIN process_template AS p ON p.id = t.process_template_id
LEFT JOIN JSON_TABLE(
  t.params_schema,
  '$[*]' COLUMNS (
    position FOR ORDINALITY,
    param_name VARCHAR(64) PATH '$.name'
  )
) AS existing ON existing.param_name = 'EXECUTE_MODE'
WHERE p.name = 'Docker-Run-Deploy'
ORDER BY t.id;

COMMIT;
