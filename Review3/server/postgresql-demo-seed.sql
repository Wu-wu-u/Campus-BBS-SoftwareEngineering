-- Campus-BBS Review3 demo seed. Run after schema.sql in a demo database.
-- All identities and credentials in this file are fictional.
BEGIN;

INSERT INTO roles (name) VALUES ('student'), ('moderator'), ('admin')
ON CONFLICT (name) DO NOTHING;

INSERT INTO campus_identity_registry (campus_no, display_name, department, identity_type, account_status, external_subject)
VALUES
  ('20260001', '林同学', '计算机学院', 'undergraduate', 'enrolled', 'demo-sub-20260001'),
  ('20260002', '周同学', '人文学院', 'undergraduate', 'enrolled', 'demo-sub-20260002'),
  ('20260003', '陈老师', '计算机学院', 'faculty', 'employed', 'demo-sub-20260003')
ON CONFLICT (campus_no) DO UPDATE SET display_name = EXCLUDED.display_name, department = EXCLUDED.department, identity_type = EXCLUDED.identity_type, account_status = EXCLUDED.account_status, external_subject = EXCLUDED.external_subject;

INSERT INTO users (id, username, campus_no, display_name, department, identity_type, account_status, external_subject, status)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'student_a', 'demo-a', '同学 A', NULL, NULL, 'active', 'demo-sub-student-a', 'active'),
  ('00000000-0000-0000-0000-000000000002', 'student_b', 'demo-b', '同学 B', NULL, NULL, 'active', 'demo-sub-student-b', 'active'),
  ('00000000-0000-0000-0000-000000000003', 'moderator_demo', 'demo-mod', '版主演示账号', NULL, NULL, 'active', 'demo-sub-moderator', 'active'),
  ('00000000-0000-0000-0000-000000000004', 'admin_demo', 'demo-admin', '管理员演示账号', NULL, NULL, 'active', 'demo-sub-admin', 'active')
ON CONFLICT (username) DO NOTHING;

INSERT INTO password_credentials (user_id, password_hash, algorithm)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'scrypt$demo-salt$052a1a2b04ed0a671a3f05d782cc92bb47f321e3871b2bf0355868518e27eeae', 'scrypt'),
  ('00000000-0000-0000-0000-000000000002', 'scrypt$demo-salt$75886594eadb6ae7cdae011ee819db6b4e05143fe7960fed811b8393521135be', 'scrypt'),
  ('00000000-0000-0000-0000-000000000003', 'scrypt$demo-salt$147a8e69013fd71188b0bf2ae2b55d4374cbc520336d5c5da79c787ce03c1ad1', 'scrypt'),
  ('00000000-0000-0000-0000-000000000004', 'scrypt$demo-salt$7e44946853b29e70c98cd42d37248495f34c554004b8be33f6ca172a021874bc', 'scrypt')
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT '00000000-0000-0000-0000-000000000001', id FROM roles WHERE name = 'student'
UNION ALL SELECT '00000000-0000-0000-0000-000000000002', id FROM roles WHERE name = 'student'
UNION ALL SELECT '00000000-0000-0000-0000-000000000003', id FROM roles WHERE name = 'student'
UNION ALL SELECT '00000000-0000-0000-0000-000000000003', id FROM roles WHERE name = 'moderator'
UNION ALL SELECT '00000000-0000-0000-0000-000000000004', id FROM roles WHERE name = 'student'
UNION ALL SELECT '00000000-0000-0000-0000-000000000004', id FROM roles WHERE name = 'admin'
ON CONFLICT DO NOTHING;

INSERT INTO boards (id, slug, name) VALUES
  ('10000000-0000-0000-0000-000000000001', 'campus-life', '校园生活'),
  ('10000000-0000-0000-0000-000000000002', 'study', '学习交流'),
  ('10000000-0000-0000-0000-000000000003', 'lost-found', '失物招领')
ON CONFLICT (slug) DO NOTHING;

COMMIT;
