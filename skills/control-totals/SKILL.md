# Reconcile against independent control totals

Get the publisher's control manifest through the handoff, before opening the candidate CSV. It contains the expected number of data records and the integer unit total for each depot. Using the candidate to generate its own expected controls would allow the same error to appear on both sides.

Parse quantity as a nonnegative ASCII decimal integer. Zero is a valid measured count. A blank, minus sign, decimal separator or thousands separator needs correction in this contract. Keep counts as integers; a floating-point accumulator can lose a unit for totals above 9007199254740992.

Compare each depot's row count and sum to its own controls. Never use only the grand total. If NORTH is 1 above and SOUTH is 1 below, the combined total still matches. If a row has an invalid quantity, report its record and mark the depot subtotal indeterminate. Counting the blank as zero creates a misleading subtotal. A missing expected depot and an unexpected depot each require review.

Worked case: expected NORTH 2 records / 20 units, SOUTH 2 records / 12 units. A file with NORTH 21 and SOUTH 11 still totals 32 units. Both groups fail reconciliation.
