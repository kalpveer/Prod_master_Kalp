-- 30 single-use codes. Each adds 10 slots on the tool where it is redeemed
-- (Validate or Grants). A code used on one tool does not add slots to the other.
-- Safe to run more than once. Existing redemptions are left as they are.

insert into public.slot_codes (code, module, slots, max_redemptions, note)
values
  ('X7K9P2M4', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('Q8V3N6Z1', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('T4R9W2J7', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('M6B1X8K5', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('P9Y2D7L4', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('Z3F8Q1N6', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('W5J2K9R7', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('N8X4V1P3', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('B2M7T9Q5', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('L6R3Z8Y1', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('K9P4W2X7', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('D1N8J5V3', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('R7Q2M6B9', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('Y4T9X1K3', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('V8L5P2N7', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('F3Z6W9J2', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('J7B1Q4M8', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('X2N9R5V6', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('C8K3Y1P7', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('G5W2L9T4', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('H9V6M3X1', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('P4J8N2Q7', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('T1Y5B9R3', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('M7X2D8K4', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('Q3L9F6V1', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('A6R2K8W5', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('U9M4P1Z7', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('E2X6N8Q3', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('B7T5V9J1', 'any', 10, 1, '10 slots on the tool where it is redeemed'),
  ('D4W8L2Y6', 'any', 10, 1, '10 slots on the tool where it is redeemed')
on conflict (code) do update set
  module = excluded.module,
  slots = excluded.slots,
  max_redemptions = excluded.max_redemptions,
  active = true,
  note = excluded.note;
