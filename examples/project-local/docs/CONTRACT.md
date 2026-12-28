# Project contract

This fictional example is not an approved guarantee for your project. Replace it
with owner-approved guarantees before adopting the policy.

## CSV export

- **Guarantee:** Keep `id` and `name` as the first two columns, in that order.
  Append new columns after them.
- **Consumer and reason:** The existing importer reads those fields by position.
  Inserting `status` between them would silently change names.
- **Verification:** Export a row with distinct values for all three fields. Run
  the existing importer and assert that the ID and name are unchanged.
