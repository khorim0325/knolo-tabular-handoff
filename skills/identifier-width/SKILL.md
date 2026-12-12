# Preserve identifiers across a tabular handoff

Use this rule when the receiver reports that an identifier lost its leading zeros. In this example the publisher's manifest sets batch_id width to four ASCII digits. A depot code and the literal batch_id together identify one shipment row. Read both fields as strings before any spreadsheet or numeric conversion.

Compare each batch_id against the declared width. A value of 0042 satisfies this contract. A value of 42 fails even if the quantity and the depot subtotal look right. Do not pad 42 to guess the missing value. Ask for a fresh export from the authoritative source as text. Another source with variable-length keys can legitimately distinguish 42 and 0042.

Check duplicate keys within each depot, including the first and repeated record numbers in the finding. The same four-digit key may occur in two different depots. Never convert the key to an integer to deduplicate it. Record numbers start at 2 after the header and count CSV records, including records with a quoted line break as one record.

Worked case: NORTH,0042,12 and SOUTH,0042,5 are distinct. A second NORTH,0042 record repeats the first key. A NORTH,42 record fails the format check independently of the quantities.
