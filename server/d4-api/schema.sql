CREATE TABLE IF NOT EXISTS builds (
  id      VARCHAR(64)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  name    VARCHAR(200) NOT NULL,
  cls     VARCHAR(32)  NOT NULL,
  updated BIGINT       NOT NULL,             -- giờ lưu trên trình duyệt (ms)
  data    MEDIUMTEXT   NOT NULL,             -- JSON của build
  deleted TINYINT(1)   NOT NULL DEFAULT 0    -- đã xoá: giữ dòng để máy khác xoá theo
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
