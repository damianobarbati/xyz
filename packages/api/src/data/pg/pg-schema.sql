create table users
(
    id            text primary key default uuidv7() not null,
    created_at    timestamptz      default now()::timestamptz(0) not null,
    updated_at    timestamptz      default now()::timestamptz(0) not null,
    deleted_at    timestamptz(0),
    email         text    not null check (email = lower(btrim(email)) and email <> '') unique,
    password_hash text    not null,
    name          text    not null check (length(name) > 0 and length(name) <= 100),
    has_2fa       boolean not null default false,
    is_superadmin boolean not null default false,
    language      text    not null default 'en' check (length(language) = 2),
    timezone      text    not null default 'UTC',
    status        text    not null default 'unlocked' check (status in ('unlocked', 'locked'))
);

create function set_updated_at() returns trigger
    language plpgsql as
$$
begin
    new.updated_at = now()::timestamptz(0);
    return new;
end;
$$;

create trigger users_set_updated_at
    before update
    on users
    for each row
execute procedure set_updated_at();
