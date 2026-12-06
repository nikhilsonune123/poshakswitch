-- Configure the default sequence start value
ALTER SEQUENCE public.users_user_id_seq
START WITH 100001;

-- Preserve existing IDs and sequence progress
SELECT setval(
    'public.users_user_id_seq',
    GREATEST(
        100001,
        COALESCE(
            (SELECT MAX(user_id) FROM public.users),
            100000
        ) + 1,
        (
            SELECT last_value +
                CASE WHEN is_called THEN 1 ELSE 0 END
            FROM public.users_user_id_seq
        )
    ),
    false
);