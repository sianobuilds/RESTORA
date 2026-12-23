PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS organizations(id TEXT PRIMARY KEY,name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS roles(id TEXT PRIMARY KEY,name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stores(id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id),name TEXT NOT NULL,cuisine TEXT NOT NULL,address TEXT NOT NULL DEFAULT '',opens TEXT NOT NULL DEFAULT '10:00',closes TEXT NOT NULL DEFAULT '22:00',target REAL NOT NULL DEFAULT 1000000,rent REAL NOT NULL DEFAULT 3000000,status TEXT NOT NULL DEFAULT '영업 전');
CREATE TABLE IF NOT EXISTS employees(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),name TEXT NOT NULL,position TEXT NOT NULL,kind TEXT NOT NULL,pay_type TEXT NOT NULL,wage REAL NOT NULL CHECK(wage>=0),joined TEXT NOT NULL,left_date TEXT DEFAULT '',status TEXT NOT NULL DEFAULT '재직',leave_balance REAL NOT NULL DEFAULT 15);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,role_id TEXT NOT NULL REFERENCES roles(id),store_id TEXT REFERENCES stores(id),employee_id TEXT REFERENCES employees(id),name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS menu_categories(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS menu_items(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),category_id TEXT NOT NULL REFERENCES menu_categories(id),name TEXT NOT NULL,price REAL NOT NULL CHECK(price>=0),sold_out INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1,available_from TEXT NOT NULL DEFAULT '00:00',available_to TEXT NOT NULL DEFAULT '23:59',station TEXT NOT NULL DEFAULT '메인');
CREATE TABLE IF NOT EXISTS menu_options(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),menu_id TEXT NOT NULL REFERENCES menu_items(id),name TEXT NOT NULL,price REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS ingredients(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),name TEXT NOT NULL,category TEXT NOT NULL,unit TEXT NOT NULL,unit_cost REAL NOT NULL CHECK(unit_cost>=0));
CREATE TABLE IF NOT EXISTS recipes(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),menu_id TEXT NOT NULL UNIQUE REFERENCES menu_items(id));
CREATE TABLE IF NOT EXISTS recipe_items(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),recipe_id TEXT NOT NULL REFERENCES recipes(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL CHECK(quantity>0),UNIQUE(recipe_id,ingredient_id));
CREATE TABLE IF NOT EXISTS inventory(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),ingredient_id TEXT NOT NULL UNIQUE REFERENCES ingredients(id),quantity REAL NOT NULL DEFAULT 0,safety REAL NOT NULL DEFAULT 0,expires TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS inventory_movements(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL,kind TEXT NOT NULL,unit_cost REAL NOT NULL,reference TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS suppliers(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),name TEXT NOT NULL,contact TEXT NOT NULL,category TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS supplier_items(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),supplier_id TEXT NOT NULL REFERENCES suppliers(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),price REAL NOT NULL CHECK(price>=0),UNIQUE(supplier_id,ingredient_id));
CREATE TABLE IF NOT EXISTS purchase_orders(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),supplier_id TEXT NOT NULL REFERENCES suppliers(id),status TEXT NOT NULL DEFAULT '승인 대기',created TEXT NOT NULL,note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS purchase_order_items(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),purchase_id TEXT NOT NULL REFERENCES purchase_orders(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL CHECK(quantity>0),unit_cost REAL NOT NULL CHECK(unit_cost>=0),received REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS goods_receipts(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),purchase_id TEXT NOT NULL REFERENCES purchase_orders(id),item_id TEXT NOT NULL REFERENCES purchase_order_items(id),quantity REAL NOT NULL,unit_cost REAL NOT NULL,status TEXT NOT NULL,created TEXT NOT NULL,note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),purchase_id TEXT NOT NULL REFERENCES purchase_orders(id),filename TEXT NOT NULL,content TEXT NOT NULL,status TEXT NOT NULL DEFAULT '검수 대기',created TEXT NOT NULL,attachment TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS stock_transfers(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),destination_id TEXT NOT NULL REFERENCES stores(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),destination_ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL CHECK(quantity>0),status TEXT NOT NULL DEFAULT '승인 대기',created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS floor_plans(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),name TEXT NOT NULL,width REAL NOT NULL DEFAULT 900,height REAL NOT NULL DEFAULT 560);
CREATE TABLE IF NOT EXISTS dining_tables(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),floor_id TEXT NOT NULL REFERENCES floor_plans(id),name TEXT NOT NULL,zone TEXT NOT NULL,shape TEXT NOT NULL,seats INTEGER NOT NULL CHECK(seats>0),x REAL NOT NULL,y REAL NOT NULL,width REAL NOT NULL,height REAL NOT NULL,rotation REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS discounts(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),name TEXT NOT NULL,rate REAL NOT NULL CHECK(rate>=0 AND rate<=100),active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),table_id TEXT NOT NULL REFERENCES dining_tables(id),status TEXT NOT NULL,created TEXT NOT NULL,closed TEXT DEFAULT '',discount REAL NOT NULL DEFAULT 0,guests INTEGER NOT NULL DEFAULT 1,note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS order_items(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),order_id TEXT NOT NULL REFERENCES orders(id),menu_id TEXT NOT NULL REFERENCES menu_items(id),name TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>0),price REAL NOT NULL,option_text TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',cost REAL NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT '대기');
CREATE TABLE IF NOT EXISTS kitchen_tickets(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),order_id TEXT NOT NULL REFERENCES orders(id),item_id TEXT NOT NULL UNIQUE REFERENCES order_items(id),station TEXT NOT NULL,status TEXT NOT NULL,priority INTEGER NOT NULL DEFAULT 0,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS consumption(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),item_id TEXT NOT NULL REFERENCES order_items(id),ingredient_id TEXT NOT NULL REFERENCES ingredients(id),quantity REAL NOT NULL,unit_cost REAL NOT NULL,restored INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),order_id TEXT NOT NULL REFERENCES orders(id),method TEXT NOT NULL,amount REAL NOT NULL CHECK(amount>0),status TEXT NOT NULL DEFAULT '결제 완료',created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS refunds(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),payment_id TEXT NOT NULL REFERENCES payments(id),amount REAL NOT NULL CHECK(amount>0),kind TEXT NOT NULL,note TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS daily_closings(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),date TEXT NOT NULL,sales REAL NOT NULL,orders INTEGER NOT NULL,created TEXT NOT NULL,UNIQUE(store_id,date));
CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),title TEXT NOT NULL,content TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS employment_contracts(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),employee_id TEXT NOT NULL REFERENCES employees(id),title TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL,document TEXT NOT NULL,signature TEXT NOT NULL DEFAULT '',employer_signature TEXT NOT NULL DEFAULT '',signed_at TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT '서명 대기');
CREATE TABLE IF NOT EXISTS employee_documents(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),employee_id TEXT NOT NULL REFERENCES employees(id),title TEXT NOT NULL,content TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),employee_id TEXT NOT NULL REFERENCES employees(id),date TEXT NOT NULL,start TEXT NOT NULL,end TEXT NOT NULL,break_minutes INTEGER NOT NULL DEFAULT 30,team TEXT NOT NULL DEFAULT '홀');
CREATE TABLE IF NOT EXISTS attendance(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),employee_id TEXT NOT NULL REFERENCES employees(id),date TEXT NOT NULL,clock_in TEXT NOT NULL,clock_out TEXT NOT NULL DEFAULT '',break_minutes INTEGER NOT NULL DEFAULT 30,status TEXT NOT NULL DEFAULT '출근',UNIQUE(employee_id,date));
CREATE TABLE IF NOT EXISTS attendance_requests(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),employee_id TEXT NOT NULL REFERENCES employees(id),date TEXT NOT NULL,clock_in TEXT NOT NULL,clock_out TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT '승인 대기');
CREATE TABLE IF NOT EXISTS leave_requests(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),employee_id TEXT NOT NULL REFERENCES employees(id),start TEXT NOT NULL,end TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT '승인 대기');
CREATE TABLE IF NOT EXISTS payroll_rules(id TEXT PRIMARY KEY,store_id TEXT NOT NULL UNIQUE REFERENCES stores(id),overtime REAL NOT NULL DEFAULT 1.5,night REAL NOT NULL DEFAULT 0.5,holiday REAL NOT NULL DEFAULT 0.5,deduction REAL NOT NULL DEFAULT 8);
CREATE TABLE IF NOT EXISTS payroll(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),employee_id TEXT NOT NULL REFERENCES employees(id),month TEXT NOT NULL,hours REAL NOT NULL,overtime_hours REAL NOT NULL,night_hours REAL NOT NULL,holiday_hours REAL NOT NULL,base REAL NOT NULL,allowance REAL NOT NULL,deduction REAL NOT NULL,net REAL NOT NULL,status TEXT NOT NULL DEFAULT '검수 대기',finalized TEXT NOT NULL DEFAULT '',UNIQUE(employee_id,month));
CREATE TABLE IF NOT EXISTS audit_logs(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id),user_id TEXT NOT NULL,action TEXT NOT NULL,entity_id TEXT NOT NULL,detail TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,action TEXT NOT NULL,result TEXT NOT NULL,created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS order_store_date ON orders(store_id,created);
CREATE INDEX IF NOT EXISTS payment_store_date ON payments(store_id,created);
CREATE INDEX IF NOT EXISTS ticket_store_status ON kitchen_tickets(store_id,status);
CREATE INDEX IF NOT EXISTS attendance_store_date ON attendance(store_id,date);
CREATE INDEX IF NOT EXISTS movement_store_date ON inventory_movements(store_id,created);
CREATE INDEX IF NOT EXISTS payment_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS refund_payment ON refunds(payment_id);
CREATE INDEX IF NOT EXISTS order_item_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS consumption_order_item ON consumption(item_id);
CREATE INDEX IF NOT EXISTS shift_employee_date ON shifts(employee_id,date);
CREATE INDEX IF NOT EXISTS receipt_store_date ON goods_receipts(store_id,created);
CREATE INDEX IF NOT EXISTS purchase_item_order ON purchase_order_items(purchase_id);
CREATE INDEX IF NOT EXISTS audit_store_created ON audit_logs(store_id,created);

-- OCR results are append-only until a reviewer saves a draft. The original
-- invoice attachment remains in the existing invoices table for old records.
CREATE TABLE IF NOT EXISTS invoice_ocr_scans(
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 invoice_id TEXT REFERENCES invoices(id),
 filename TEXT NOT NULL,
 attachment TEXT NOT NULL,
 image_hash TEXT NOT NULL,
 result_json TEXT NOT NULL,
 created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS invoice_reviews(
 invoice_id TEXT PRIMARY KEY REFERENCES invoices(id),
 store_id TEXT NOT NULL REFERENCES stores(id),
 supplier_id TEXT REFERENCES suppliers(id),
 supplier_name TEXT NOT NULL DEFAULT '',
 transaction_date TEXT NOT NULL DEFAULT '',
 document_number TEXT NOT NULL DEFAULT '',
 document_number_key TEXT NOT NULL DEFAULT '',
 total_amount REAL,
 confidence REAL,
 image_hash TEXT NOT NULL DEFAULT '',
 ocr_json TEXT NOT NULL DEFAULT '',
 review_json TEXT NOT NULL,
 approved_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS invoice_receipt_links(
 id TEXT PRIMARY KEY,
 invoice_id TEXT NOT NULL REFERENCES invoices(id),
 line_id TEXT NOT NULL,
 receipt_id TEXT NOT NULL UNIQUE REFERENCES goods_receipts(id),
 mode TEXT NOT NULL CHECK(mode IN ('existing','new')),
 created TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS invoice_approved_document ON invoice_reviews(store_id,supplier_id,transaction_date,document_number_key) WHERE approved_at<>'' AND document_number_key<>'';
CREATE UNIQUE INDEX IF NOT EXISTS invoice_approved_image ON invoice_reviews(store_id,image_hash) WHERE approved_at<>'' AND image_hash<>'';
CREATE INDEX IF NOT EXISTS invoice_receipt_document ON invoice_receipt_links(invoice_id);
