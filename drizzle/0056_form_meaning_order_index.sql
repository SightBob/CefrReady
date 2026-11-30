-- Fix form-meaning test-set order.
--
-- Sets 1..5 were all created with order_index = 0, so the catalogue order was
-- non-deterministic (Set 1 / Set 4 appeared swapped on /tests/form-meaning).
-- Renumber every set by the number in its name (Set 1 -> 1 ... Set 20 -> 20).
-- Idempotent: safe to run again.

UPDATE test_sets
SET order_index = (regexp_match(name, 'Set\s+(\d+)'))[1]::int,
    updated_at = now()
WHERE section_id = 'form-meaning';
