# Troubleshooting

Look for the message you see, or for what went wrong. If nothing here helps, [report the problem](#report-a-problem).

## The page does not start

**“The converter did not start.”** Something was not loaded, the browser is too old, or something blocks the script in the page. Reload. Then update the browser, or open the page in Chrome, Edge, Firefox or Safari.

**“This page needs JavaScript…”** The program you opened it with only shows a preview: a mail program, a file manager, or the Files app on a phone. Save the file and open it in a browser, or open the page from a website.

**“This copy of the page is missing a part it needs.”** The download stopped halfway. The complete file is larger than 11 MB. Download it again.

**“The page has been updated since you opened it.”** A newer version is on the website. Reload the page and open your file again.

**“This conversion needs a part of the page that is not on your device yet.”** You are offline, and this kind of conversion was never used here before. Connect once. To have everything for the next journey, choose “Keep everything for offline use” under “Does it work without the internet?”.

**The page is plain text full of code.** GitHub shows a file’s source. Use “Download raw file” on its page, then open the saved file.

## A file does not open

| Message                                                                             | What to do                                                                                                                                |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| “This file is empty”                                                                | The file has no contents. Files that are still in the cloud, such as in OneDrive or iCloud, can look like this until they are downloaded. |
| “…is damaged or incomplete…”                                                        | Download or copy the file again. If the program that made it can still open it, save it there under a new name and convert that.          |
| “This PDF needs a password”                                                         | Type the password in the page.                                                                                                            |
| “The first pages of this PDF could not be read within 30 seconds”                   | Open it in a PDF program, print it to a new PDF, and convert that one.                                                                    |
| “This Office file is locked with a password”                                        | Open it in Word, Excel or PowerPoint, remove the password under File, Info, Protect, save it, and convert it.                             |
| “…locked with DRM by its seller”                                                    | Books bought in a shop are often locked. They cannot be converted.                                                                        |
| “Pages files cannot be read…”, “Keynote files cannot be read…”                      | In the Apple app choose File, Export To, and pick Word or PowerPoint. Apple Numbers opens directly.                                       |
| “This Numbers file is of a kind this page cannot read”                              | In Numbers choose File, Export To, Excel. Numbers files that other software has made are the usual cause.                                 |
| “…from a version of Office before 1997”                                             | Open it in [LibreOffice](https://www.libreoffice.org), save it as `.docx` or `.xlsx`, and convert that.                                   |
| “This does not look like a real .xyz file”                                          | The name ends in one format, but the contents are something else. Find out which program made it.                                         |
| “This JSON has a mistake on line 12”                                                | Open the file in a text editor and look at that line and the one above it. The same goes for YAML, TOML and XML.                          |
| “This file is too large for the memory this browser has”                            | Close other tabs and try again. Convert some of the pages, or one sheet at a time, or use a computer with more memory.                    |
| “This file is nested thousands of levels deep”                                      | No real document is. The file is damaged, or made to cause trouble.                                                                       |
| “Reading this file takes far longer than its size explains”                         | A library got stuck in it, so the page stopped. The file is probably damaged. Save it again in the program that made it.                  |
| “This YAML contains a value that refers to itself”, “…repeats its values so often…” | Such files cannot be written in another format. Take the references (`&` and `*`) out.                                                    |
| “Something in this file could not be read”                                          | The page met something that it does not know. Please [report it](#report-a-problem).                                                      |

**A folder adds nothing.** Some browsers do not hand over folders on a page that was opened from disk. Open the folder, select the files in it, and drop those.

**A file has a dot in front of its name.** Such hidden files are left out of folders and ZIPs.

## A result is not right

### From a PDF

A PDF only stores where each word stands. The page works out the paragraphs, headings, lists and tables from the positions, and sometimes gets one wrong.

- **A table is split, or its columns are mixed up.** Tables with lines around the cells come out best. Tables with only horizontal lines, such as financial statements, are the hardest. Pick Word instead of Excel to see the table with the text around it, or “Spaced like the page” under “Arrange the text” for plain text.
- **Two columns of text are mixed.** Please report it with a sample. Columns should be read one after the other.
- **Page numbers or headers are missing.** They are left out because they repeat on every page. “Keep repeated page headers and footers” brings them back.
- **Letters are wrong or missing.** Some PDFs do not say which letters their shapes stand for, and copying from any PDF reader gives the same nonsense. Convert the pages to PNG, then convert those pictures: their words are read with OCR.
- **“Page 7 could not be read and is left out.”** That page is damaged. Convert it to a picture to see what is on it.

### From a scan or photo

- **Many wrong words.** Use a straight, sharp picture with good light, about 300 dpi. Check that the right language is chosen.
- **“No text was found in this picture.”** The text may be too small, handwritten, or in another script. To keep the picture itself, choose “Place the picture itself”.

### Tables, Excel and CSV

- **Excel shows a CSV file in one column.** Excel in your country expects semicolons. Choose them under “Separate values with”, or save as Excel instead.
- **“3 texts here start like a formula…”** Excel runs cells that start with `=` or `@` when it opens a CSV file. If you do not trust where the file comes from, turn on “Stop texts from running as formulas”, or save as Excel instead.
- **Excel shows accents as strange signs.** Turn on “Mark as UTF-8 so Excel shows accents”.
- **Strange signs right after opening a CSV or text file.** The file uses an older encoding. Choose it under “Text encoding”.
- **Zeros at the start are gone.** They are kept in the file that you download. Excel removes them when it opens a CSV file. Save as Excel instead.
- **Dates stayed text.** Every date in the column can be read in two ways, such as 03/04/2026. Change them to 2026-04-03 in the source.
- **Cells are blank, and the page mentions formulas without a saved result.** Open the workbook in Excel or LibreOffice, save it, and convert it again.

### Word, PDF and other documents

- **The pages look different from Word’s.** Documents are set again in a layout of their own. For an exact copy, use Save as PDF in Word.
- **Headers, footers or comments are missing.** They are not carried over. The page says so under “Not kept”.
- **Pictures are missing.** A Markdown file or web page does not contain its pictures. It only names them, and a browser may not fetch files from your device by itself. The page lists the missing ones above the formats: choose “Add the pictures” or “Add their folder”. The result is then made again.
- **“None of the missing pictures was among the chosen files.”** The names have to match. Folders and capitals do not matter.
- **Pictures on a website could not be loaded.** Many sites do not let other pages read their pictures. Open the link, save the picture, and add it. In Claude’s viewer this is the only way; the saved page can load them.
- **“1 picture is not in the result, because it is damaged…”** Open the picture in another program and save it again, as PNG or JPG. Old drawings from Office (EMF, WMF) also belong here: no browser can show them.
- **A diagram stayed text.** There is a mistake in it, and the note above the result says where. Only Mermaid diagrams are drawn.
- **Word opens the file in Protected View.** Windows does that with every downloaded file. Choose “Enable Editing”.

## Saving and copying

- **Nothing happens after “Download”.** Look in the browser’s downloads. Some browsers ask first when a page saves several files.
- **“The browser did not allow copying.”** Select the text in the preview and copy it from there, or download the file.
- **The file comes inside a ZIP.** Several files always do. In Claude’s viewer this also happens to types that the viewer cannot save directly.
- **“Let this artifact download a file?”** Claude’s viewer asks this before it saves something. Choose “Save file”.
- **“The viewer allows only a few downloads in a row.”** Wait a moment and try again. The saved page has no such limit.

## It is slow

- The first conversion of each kind takes longer, because its engine is unpacked first.
- Reading a scan takes one or two seconds a page on a laptop, and longer on a phone. A computer with four or more processor cores reads three pages at once.
- “Stop” ends a conversion at any time.
- If the page no longer reacts, reload it. Your files are unchanged.

## Settings are forgotten

Private windows do not keep them. A page opened from disk keeps them only as long as it stays in the same place.

## Report a problem

Use the “Issues” tab on GitHub, if this project has one there. These four things help most:

- the version, which stands at the bottom of the page
- your browser and device
- which format you converted to which
- a small file that shows the problem

Issues are public, so do not attach files with private content. If the page said that something could not be read, open the browser’s console (F12, then “Console”) and copy the red message there. It says what went wrong inside.

Weaknesses that could put people at risk belong in a [private report](../SECURITY.md).
