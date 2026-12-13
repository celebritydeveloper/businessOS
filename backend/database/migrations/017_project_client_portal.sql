UPDATE `creative_projects`
SET `public_token` = LOWER(CONCAT(MD5(RAND()), MD5(RAND())))
WHERE `public_token` IS NULL;