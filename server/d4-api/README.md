# d4-api

API nhỏ (PHP + MySQL) cho "Danh sách build" chung của trang. **Không cần đăng nhập: ai cũng xem, sửa và xoá được.** Không có API thì trang vẫn lưu trong trình duyệt.

- `public/index.php` → `/var/www/d4-api/public/index.php`
- `schema.sql`: tạo bảng `builds` trong database `d4`
  (DB tạo trước khi có cột season: `ALTER TABLE builds ADD COLUMN season SMALLINT UNSIGNED NULL AFTER updated;`, chạy trước khi chép `index.php` mới)
- `nginx-limit.conf` → `/etc/nginx/conf.d/d4-api.conf` (giới hạn số lần gọi)
- `nginx.conf`: đoạn `location` chèn vào server block HTTPS
- `/var/www/d4-api/config.php` (chỉ có trên server, quyền 640 `root:www-data`):

```php
<?php
return ['db' => 'd4', 'user' => 'd4', 'pass' => '…'];
```

Xoá trên trang chỉ ẩn build. Khôi phục: `UPDATE builds SET deleted = 0 WHERE id = '…';`
