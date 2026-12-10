# Tests (UAT)

These boot the real site (`index.html` + `js/`) in a simulated browser against a fake GitHub and the
real Worker code, then act like an admin: record, edit and delete matches, add players, lose a
connection, use two devices at once, and so on.

```
cd tests
npm install
npm test
```

Needs Node 20 or newer. Nothing here talks to the real GitHub or touches your data.
