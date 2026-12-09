const path = require("path");
const authPath = require.resolve(path.join(process.cwd(), "middleware/auth"));
require.cache[authPath] = { id: authPath, filename: authPath, loaded: true, exports: { requireCompanyAuth: (req, res, next) => { req.companyId = "000000000000000000000001"; next(); }, requireAuth: (req, res, next) => next() } };
const express = require("express");
const http = require("http");
const hiring = require(path.join(process.cwd(), "routes/hiring"));
const app = express();
app.use("/c", hiring.companyRouter || hiring);
const srv = app.listen(0, async () => {
  const port = srv.address().port;
  const get = (u) => new Promise((ok) => http.get({ port, path: u }, (r) => { const b = []; r.on("data", (d) => b.push(d)); r.on("end", () => ok({ status: r.statusCode, type: r.headers["content-type"], body: Buffer.concat(b) })); }));
  const x = await get("/c/exams/template?format=xlsx");
  const c = await get("/c/exams/template?format=csv");
  console.log("xlsx", x.status, x.type, x.body.length, "PK:", x.body.slice(0, 2).toString());
  console.log("csv", c.status, c.type, c.body.toString().split("\r\n").length, "lines");
  const ExcelJS = require("exceljs");
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(x.body);
  console.log("sheets:", wb.worksheets.map((w) => w.name + "(" + w.rowCount + ")").join(", "));
  fs = require("fs"); fs.writeFileSync("/tmp/tpl.xlsx", x.body); fs.writeFileSync("/tmp/tpl.csv", c.body);
  srv.close(); process.exit(0);
});
  