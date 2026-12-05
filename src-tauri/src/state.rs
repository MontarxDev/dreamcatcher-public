use dreamcatcher_db::Database;
use std::sync::Mutex;

pub struct DbState(pub Mutex<Database>);
