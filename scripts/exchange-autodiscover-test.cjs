const assert = require('node:assert/strict')
const path = require('node:path')
const esbuild = require('esbuild')

const source = path.resolve(__dirname,'../src/main/autoconfig.ts')
const output = esbuild.buildSync({
  entryPoints: [source],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: ['electron']
}).outputFiles[0].text
const loadedModule = { exports: {} }
new Function('require','module','exports','__dirname','__filename',output)(require,loadedModule,loadedModule.exports,path.dirname(source),source)

const xml = `<?xml version="1.0" encoding="utf-8"?>
<Autodiscover xmlns="http://schemas.microsoft.com/exchange/autodiscover/responseschema/2006">
  <Response>
    <Account>
      <Protocol>
        <Type>IMAP</Type>
        <Server>mail.contoso.example</Server>
        <Port>993</Port>
        <Encryption>SSL</Encryption>
      </Protocol>
      <Protocol>
        <Type>SMTP</Type>
        <Server>smtp.contoso.example</Server>
        <Port>587</Port>
        <Encryption>TLS</Encryption>
      </Protocol>
    </Account>
  </Response>
</Autodiscover>`

const result = loadedModule.exports.parseAutodiscoverXml(xml,'user@contoso.example')
assert(result)
assert.equal(result.provider,'exchange')
assert.equal(result.source,'autodiscover')
assert.equal(result.imap.host,'mail.contoso.example')
assert.equal(result.imap.port,993)
assert.equal(result.imap.secure,true)
assert.equal(result.smtp.host,'smtp.contoso.example')
assert.equal(result.smtp.port,587)
assert.equal(result.smtp.starttls,true)
console.log('OK Exchange Autodiscover maps IMAP and SMTP settings')
