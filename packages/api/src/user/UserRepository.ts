import { Repository } from "nano-fw/data";
import type { UserRow, UserRowInsert, UserRowUpdate } from "types/User.ts";
import { database } from "#api/data/pg/client.ts";

const UserRepository = new Repository<UserRow, UserRow, UserRowInsert, UserRowUpdate>({ database, tableName: "users" });

export default UserRepository;
