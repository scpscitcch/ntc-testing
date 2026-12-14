-- Stage 4 validation fix: zero is a valid stored value only when a CP code explicitly has no_discount set.
alter table public.promo_codes drop constraint if exists promo_codes_discount_value_check;
alter table public.promo_codes add constraint promo_codes_discount_value_check
  check (discount_value > 0 or no_discount);
