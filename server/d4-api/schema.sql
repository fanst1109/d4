CREATE TABLE IF NOT EXISTS builds (
  id      VARCHAR(64)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  name    VARCHAR(200) NOT NULL,
  cls     VARCHAR(32)  NOT NULL,
  updated BIGINT       NOT NULL,             -- giờ lưu theo server (ms)
  season  SMALLINT UNSIGNED NULL,            -- season của data build dùng (16 = S16), NULL = chưa rõ
  data    MEDIUMTEXT   NOT NULL,             -- JSON của build
  deleted TINYINT(1)   NOT NULL DEFAULT 0    -- đã xoá: ẩn khỏi danh sách, còn khôi phục được
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
