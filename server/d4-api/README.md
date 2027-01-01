# d4-api

API nhỏ (PHP + MySQL) để "Build của tôi" đồng bộ giữa các máy. Trang vẫn chạy bình thường khi không có API.

- `public/index.php` → `/var/www/d4-api/public/index.php`
- `schema.sql`: tạo bảng `builds` trong database `d4`
- `nginx.conf`: đoạn `location` chèn vào server block HTTPS
- `/var/www/d4-api/config.php` (chỉ có trên server, quyền 640 `root:www-data`):

```php
<?php
return ['db' => 'd4', 'user' => 'd4', 'pass' => '…', 'key_sha256' => '<sha256 của mã bí mật>'];
```

Trên trang: "Build của tôi" → dán **mã kết nối** `https://<tên miền>/d4-api/#<mã bí mật>`. Mã chỉ lưu trong trình duyệt, không ghi vào repo.

Đổi mã: `printf %s "<mã mới>" | sha256sum`, thay `key_sha256` trong `config.php`.
