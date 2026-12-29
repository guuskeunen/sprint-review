# Changelog

All notable changes are listed here, written per release from the commit messages ([Conventional Commits](https://www.conventionalcommits.org)). Versions follow [Semantic Versioning](https://semver.org).

## [0.11.1](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.11.0...sprint-review-v0.11.1) (2026-12-29)


### Fixed

* **screens:** required screenshots fail only when none were taken, and a release range finds its before pictures ([#151](https://github.com/guuskeunen/sprint-review/issues/151)) ([9b4542e](https://github.com/guuskeunen/sprint-review/commit/9b4542e3c6b0ae8f2ebab288749d864cd5e3bd9c))

## [0.11.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.10.1...sprint-review-v0.11.0) (2026-12-24)


### Added

* **ai:** Gemini on Vertex AI as a provider, signed in with a service account ([#146](https://github.com/guuskeunen/sprint-review/issues/146)) ([90f647b](https://github.com/guuskeunen/sprint-review/commit/90f647b48390e5ce0572338e0d8d0e90537adfb9))


### Fixed

* **deck:** the PowerPoint follows the HTML deck's look ([#144](https://github.com/guuskeunen/sprint-review/issues/144)) ([41e9a7c](https://github.com/guuskeunen/sprint-review/commit/41e9a7cfc273768fcec3c2d7aff5ff24729494a9))
* **review:** a range of tags no longer counts the --from release ([#148](https://github.com/guuskeunen/sprint-review/issues/148)) ([9ffcc7f](https://github.com/guuskeunen/sprint-review/commit/9ffcc7fac4b00f60126e453a5c1c5af52c003814))
* **review:** a range with no product commits makes a short deck instead of failing ([#147](https://github.com/guuskeunen/sprint-review/issues/147)) ([789f675](https://github.com/guuskeunen/sprint-review/commit/789f675b03e70c9e50be7d62c9dccf4a56319041))
* **screens:** say who keeps generated scripts from changing data, and add a look-only mode ([#143](https://github.com/guuskeunen/sprint-review/issues/143)) ([c8501c1](https://github.com/guuskeunen/sprint-review/commit/c8501c1d33c46b1f4e7bd20530e1b0154a2a986d))
* **screens:** screenshots that were not taken show in checks.md, and can fail the run ([#145](https://github.com/guuskeunen/sprint-review/issues/145)) ([b00b9ad](https://github.com/guuskeunen/sprint-review/commit/b00b9ad79181880fcecdf66296a0aa6c35377fac))


### Docs

* Product Hunt badge in the README and on the website ([#132](https://github.com/guuskeunen/sprint-review/issues/132)) ([273654e](https://github.com/guuskeunen/sprint-review/commit/273654ebb209a5e2dd8c11e9d5bb321305cf5a84))

## [0.10.1](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.10.0...sprint-review-v0.10.1) (2026-12-11)


### Fixed

* **screens:** close-ups only for the themes with a slide of their own ([#130](https://github.com/guuskeunen/sprint-review/issues/130)) ([712cb33](https://github.com/guuskeunen/sprint-review/commit/712cb33ce5473b44f505d2750a798a54c70ed8eb))

## [0.10.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.9.0...sprint-review-v0.10.0) (2026-12-11)


### Added

* **screens:** a close-up script starts from its page and the kit's fixtures, not from guesses ([#129](https://github.com/guuskeunen/sprint-review/issues/129)) ([b0e238e](https://github.com/guuskeunen/sprint-review/commit/b0e238e677011f14f4bab3b8168e2be0f50039c9))


### Docs

* what a chat can't do comes first: close-ups, the picture check, reviews from CI ([#127](https://github.com/guuskeunen/sprint-review/issues/127)) ([a9c4104](https://github.com/guuskeunen/sprint-review/commit/a9c410478d7e17ad08fb7cc9e1a2f9258e782a98))

## [0.9.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.8.0...sprint-review-v0.9.0) (2026-12-11)


### Added

* **screens:** better generated close-ups: the feature in use, the page on a retry, more slots ([#124](https://github.com/guuskeunen/sprint-review/issues/124)) ([049b057](https://github.com/guuskeunen/sprint-review/commit/049b05799414c8fab44d5a0c5458cc6c4b2eae23))
* **screens:** scripts that took a good close-up become examples for the next ones ([#125](https://github.com/guuskeunen/sprint-review/issues/125)) ([63041e5](https://github.com/guuskeunen/sprint-review/commit/63041e59f26033f1300255fcdcc8cbd4c5d8a195))


### Fixed

* **screens:** a close-up whose script failed says the script's own error ([#121](https://github.com/guuskeunen/sprint-review/issues/121)) ([7c2c003](https://github.com/guuskeunen/sprint-review/commit/7c2c0038e9b2b70f71b2b493c975e084d68e5568))

## [0.8.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.7.0...sprint-review-v0.8.0) (2026-12-11)


### Added

* **screens:** screenshots.generate, close-ups written per theme at review time and thrown away ([#119](https://github.com/guuskeunen/sprint-review/issues/119)) ([4d58c65](https://github.com/guuskeunen/sprint-review/commit/4d58c65beaeefe3b8e1bab34ef2a956d0e8c1c86))


### Fixed

* **ci:** keep the release's sprint review deck as an artifact ([#116](https://github.com/guuskeunen/sprint-review/issues/116)) ([8d7991c](https://github.com/guuskeunen/sprint-review/commit/8d7991c5c518fbe75c55eaf968536ecfce3f7f97))
* **ci:** the release's sprint review installs the published version ([#113](https://github.com/guuskeunen/sprint-review/issues/113)) ([95ce3f3](https://github.com/guuskeunen/sprint-review/commit/95ce3f3d8982b18b983f92a5a70a553c4ea6cb75))
* **ci:** the release's sprint review reads the config of its branch ([#115](https://github.com/guuskeunen/sprint-review/issues/115)) ([28f4a6c](https://github.com/guuskeunen/sprint-review/commit/28f4a6ccb5925b9fe5d4d24add0d771ae585fa9a))


### Docs

* screenshots.generate in how it works, the GitHub Action guide and the README ([#120](https://github.com/guuskeunen/sprint-review/issues/120)) ([b77f87f](https://github.com/guuskeunen/sprint-review/commit/b77f87f67af3f48ce11eec38da11593ff232b3d1))

## [0.7.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.6.0...sprint-review-v0.7.0) (2026-12-10)


### Added

* **capture:** steps before a picture, and hide for floating widgets ([#111](https://github.com/guuskeunen/sprint-review/issues/111)) ([1bb1816](https://github.com/guuskeunen/sprint-review/commit/1bb18163970b2f478873bd5ca7dc33ecbffeeceb))
* **deck:** an icon above a point on a theme slide ([#93](https://github.com/guuskeunen/sprint-review/issues/93)) ([7a6a0a8](https://github.com/guuskeunen/sprint-review/commit/7a6a0a8134ee283d03f2034f4c3ff6ac323f6bb2))
* **deck:** choose the cover picture: a screen, the logo or none ([#94](https://github.com/guuskeunen/sprint-review/issues/94)) ([7bf5ff8](https://github.com/guuskeunen/sprint-review/commit/7bf5ff8046fbf3b89b9a0fa882d658c1ed66dd58))
* **deck:** point icons replace the theme icon; a text layout shows no icons ([#107](https://github.com/guuskeunen/sprint-review/issues/107)) ([92e5c4b](https://github.com/guuskeunen/sprint-review/commit/92e5c4b590a908aab39b0820119bec93bdb07bd7))
* **deck:** the cover shows no picture by default; a logo cover sits on a white plate ([#106](https://github.com/guuskeunen/sprint-review/issues/106)) ([5c7a943](https://github.com/guuskeunen/sprint-review/commit/5c7a9430cdb8355a35509757923f224a5cacac9a))
* **git:** n8n workflow changes in words, and onlyPaths for a review of one folder ([#80](https://github.com/guuskeunen/sprint-review/issues/80)) ([0e48a6f](https://github.com/guuskeunen/sprint-review/commit/0e48a6ff53f7cff912b9e4e09568e3da0bb05e83))
* **review:** name theme slides without a picture; the skill offers close-up shots ([#108](https://github.com/guuskeunen/sprint-review/issues/108)) ([20dfcfc](https://github.com/guuskeunen/sprint-review/commit/20dfcfc08baa0c643df4c0db752f6445849aa5cd))
* **screens:** screenshots.local, pictures your own script takes, kept on this machine ([#110](https://github.com/guuskeunen/sprint-review/issues/110)) ([359df81](https://github.com/guuskeunen/sprint-review/commit/359df8127871341d9d30d57841bed2d73913a468))


### Fixed

* **action:** keep model keys and tokens set in the workflow env ([#103](https://github.com/guuskeunen/sprint-review/issues/103)) ([9893490](https://github.com/guuskeunen/sprint-review/commit/98934902a3f794740eb801fde74dffa899a6e63a))
* **action:** the checks output is the path of checks.md, and the job summary no longer fails ([#90](https://github.com/guuskeunen/sprint-review/issues/90)) ([6228bcf](https://github.com/guuskeunen/sprint-review/commit/6228bcfe0b3230ba04a0f474cd4604e9e413332b))
* **ai:** keep product facts with a number; drop only a metric that moved by a size ([#100](https://github.com/guuskeunen/sprint-review/issues/100)) ([f18800d](https://github.com/guuskeunen/sprint-review/commit/f18800d52cc92c9e1cc80cd4ad9d75b065103492))
* **ai:** keep standard names like UTF-8 and SHA-256 when stripping ticket keys ([#104](https://github.com/guuskeunen/sprint-review/issues/104)) ([2a81d37](https://github.com/guuskeunen/sprint-review/commit/2a81d376b34b37aa683a0ce5ab9d648b0c09282a))
* **deck:** "Last sprint" shows progress toward each milestone, and is left out when nothing moved ([#92](https://github.com/guuskeunen/sprint-review/issues/92)) ([34f0705](https://github.com/guuskeunen/sprint-review/commit/34f0705a65b1bb54292503869cd353b9b27c46e5))
* **deps:** Bump sharp from 0.35.5 to 0.35.6 ([#82](https://github.com/guuskeunen/sprint-review/issues/82)) ([4eeadd8](https://github.com/guuskeunen/sprint-review/commit/4eeadd804b6cfad0e14ad07f8f493a355713fa28))
* **editor:** the PDF download opens the print dialog again ([#97](https://github.com/guuskeunen/sprint-review/issues/97)) ([65e2f88](https://github.com/guuskeunen/sprint-review/commit/65e2f889c2f856636a4942091cbccc24fd4b384c))
* **git:** one commit GitHub doesn't know no longer stops pull request lookups ([#98](https://github.com/guuskeunen/sprint-review/issues/98)) ([ef32a34](https://github.com/guuskeunen/sprint-review/commit/ef32a34da8813b0df4a3b1ee3cc53e2f16e94e3f))
* **review:** the default sprint ends on the local day, not the UTC day ([#101](https://github.com/guuskeunen/sprint-review/issues/101)) ([19a2caf](https://github.com/guuskeunen/sprint-review/commit/19a2cafb093ecff3669a5f26b0e0587321c48b84))
* say when pull requests are skipped for want of a token, in doctor, --dry-run and the run ([#91](https://github.com/guuskeunen/sprint-review/issues/91)) ([42de272](https://github.com/guuskeunen/sprint-review/commit/42de27272e941a82487c301bdd7f1b25bb235ce0))
* **screens:** a before-and-after crop near the right edge keeps its full width ([#105](https://github.com/guuskeunen/sprint-review/issues/105)) ([ab431e4](https://github.com/guuskeunen/sprint-review/commit/ab431e43f736ee8799858417f5a7dc8e68d16b5c))
* **screens:** a captured "after" picture is taken during the sprint ([#99](https://github.com/guuskeunen/sprint-review/issues/99)) ([8805f78](https://github.com/guuskeunen/sprint-review/commit/8805f787e30ef2a593fe66a5fad1fb7856385c1b))
* **screens:** a close-up is not cropped again; a tall picture shows whole ([#109](https://github.com/guuskeunen/sprint-review/issues/109)) ([639904f](https://github.com/guuskeunen/sprint-review/commit/639904fc57710a268301e56976378eebb3281728))
* **screens:** frame the change the caption is about, drop trivial changes and empty pictures ([#95](https://github.com/guuskeunen/sprint-review/issues/95)) ([0d97f56](https://github.com/guuskeunen/sprint-review/commit/0d97f56b9789844330d302c10bd6a61a4b9c1485))
* **serve:** without a token, refuse requests from other websites ([#102](https://github.com/guuskeunen/sprint-review/issues/102)) ([93fa1e1](https://github.com/guuskeunen/sprint-review/commit/93fa1e189e84379b85e5084592b7da01e58e91fd))


### Docs

* the website, README and demo deck show today's new features ([#96](https://github.com/guuskeunen/sprint-review/issues/96)) ([acd97cd](https://github.com/guuskeunen/sprint-review/commit/acd97cd4f72bacb3d8b57514358a9c1a381c0986))

## [0.6.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.5.0...sprint-review-v0.6.0) (2026-11-29)


### Added

* **brand:** a website brand also puts its font files inside the deck ([#53](https://github.com/guuskeunen/sprint-review/issues/53)) ([076bdf0](https://github.com/guuskeunen/sprint-review/commit/076bdf0b1bae09b8696357c2c0f6fae89955d7cf))
* **context:** the changelog and GitHub releases as context, and the released versions on the deck ([#66](https://github.com/guuskeunen/sprint-review/issues/66)) ([007225a](https://github.com/guuskeunen/sprint-review/commit/007225a9ef68fb7787711aee31689fd037205471))
* **deck:** also shipped, first-time names and thin-deck retry; judge in list, budget and meeting setups ([#75](https://github.com/guuskeunen/sprint-review/issues/75)) ([869376a](https://github.com/guuskeunen/sprint-review/commit/869376ab00576a7c78b445e34a9797b024bd5dd8))
* **deck:** download the PDF and PowerPoint right where the deck opens ([#57](https://github.com/guuskeunen/sprint-review/issues/57)) ([09b27fa](https://github.com/guuskeunen/sprint-review/commit/09b27fa4c6eeeac2eebf0464c06b84c24181b75a))
* **deck:** screenshots on theme slides, readable before/after, embedded brand fonts, an audience slide; README on what a chat doesn't give you ([#78](https://github.com/guuskeunen/sprint-review/issues/78)) ([b9d0050](https://github.com/guuskeunen/sprint-review/commit/b9d00500ffaad11efd27bcbbe2dc15aafa9d1af6))
* **doctor:** doctor --live checks the model with one tiny call ([#65](https://github.com/guuskeunen/sprint-review/issues/65)) ([e9e47cb](https://github.com/guuskeunen/sprint-review/commit/e9e47cbb17fe95060890a68764eb1b2e19cf7c2d))
* **init:** ask for the product and website, and show the brand it finds ([#55](https://github.com/guuskeunen/sprint-review/issues/55)) ([cc9a936](https://github.com/guuskeunen/sprint-review/commit/cc9a93658fdb28b6c79e2a824835e9dac69f5a81))
* **issues:** the writer reads the issues commits and pull requests close, from GitHub, Linear and Jira ([#63](https://github.com/guuskeunen/sprint-review/issues/63)) ([1c2b3ba](https://github.com/guuskeunen/sprint-review/commit/1c2b3ba7a20fa97ca1e3f274e0bcf18e039a1e4d))
* **repos:** review a GitHub repository without a clone, and several repositories in one review ([#68](https://github.com/guuskeunen/sprint-review/issues/68)) ([4a55224](https://github.com/guuskeunen/sprint-review/commit/4a55224dd549ce6a1482523f6b5d50c3cf3a78c4))
* **screens:** close-ups of the change, stop asking a failing model, picture passes in parallel ([#64](https://github.com/guuskeunen/sprint-review/issues/64)) ([f000772](https://github.com/guuskeunen/sprint-review/commit/f00077211ba781b2406a1c42fb568eb08dfda65d))
* **screens:** compare before and after pictures, remember picture answers and use them as alt text ([#61](https://github.com/guuskeunen/sprint-review/issues/61)) ([2ce318a](https://github.com/guuskeunen/sprint-review/commit/2ce318a608d44d1fd1c9a63f017d8732a783fd71))
* **screens:** screenshots.descriptions tells the writer what each picture shows ([#58](https://github.com/guuskeunen/sprint-review/issues/58)) ([a6f54ea](https://github.com/guuskeunen/sprint-review/commit/a6f54ea4f1403ee33e26dfacfa9aab6986f24e65))
* **screens:** the model looks at the screenshots, so no slide gets the wrong one ([#59](https://github.com/guuskeunen/sprint-review/issues/59)) ([0316e57](https://github.com/guuskeunen/sprint-review/commit/0316e57fe177be05a24bf0fc32722104869ee28c))
* **serve:** a web service and Docker image, for n8n, Make, Zapier and other HTTP tools ([#67](https://github.com/guuskeunen/sprint-review/issues/67)) ([4339686](https://github.com/guuskeunen/sprint-review/commit/4339686438069c61470b2cb540fafe735f1cf67b))
* **writer:** a short, plain brief instead of a long rule list, so lines say specifically what changed ([#77](https://github.com/guuskeunen/sprint-review/issues/77)) ([e33429b](https://github.com/guuskeunen/sprint-review/commit/e33429b71e61b64d539f1b5ee7728bb1915dcbfc))


### Fixed

* **deck:** name the product on the cover when there is no organization ([#56](https://github.com/guuskeunen/sprint-review/issues/56)) ([1db56c1](https://github.com/guuskeunen/sprint-review/commit/1db56c1bea26f0a4c7b670a5fd11f7713b9ba400))
* **screens:** say why captures from after the sprint's end are left out ([#54](https://github.com/guuskeunen/sprint-review/issues/54)) ([708c16c](https://github.com/guuskeunen/sprint-review/commit/708c16ca0bf12ce10dc85d88428326c560054df1))
* **test:** tests and benchmark runs no longer leave their temp folders behind ([#76](https://github.com/guuskeunen/sprint-review/issues/76)) ([ecb7c90](https://github.com/guuskeunen/sprint-review/commit/ecb7c90971c0a0e4d2b58d58ce1684dd898f4eb2))
* what a day of real runs showed: branch, key check, progress, input checks, config lookup, init and plugin key ([#52](https://github.com/guuskeunen/sprint-review/issues/52)) ([42183b8](https://github.com/guuskeunen/sprint-review/commit/42183b80fca9fd4755d9d619f00c3a53615cf61f))
* what the essentium sprint review showed: streaming, phone slides, headline, download, roadmap ([#51](https://github.com/guuskeunen/sprint-review/issues/51)) ([dc58014](https://github.com/guuskeunen/sprint-review/commit/dc58014c8d1cab40a09cf1099cb3a15f2514c377))
* **writer:** never repeat a business result planted in a commit; harder benchmark cases and what each way gives ([#71](https://github.com/guuskeunen/sprint-review/issues/71)) ([ee58062](https://github.com/guuskeunen/sprint-review/commit/ee58062898eb2f508d8d74b2ecee5aade809a7ef))


### Faster

* **ai:** prompt caching for Anthropic and Bedrock, cached tokens priced in the cost ([#62](https://github.com/guuskeunen/sprint-review/issues/62)) ([3bf5c51](https://github.com/guuskeunen/sprint-review/commit/3bf5c5183a541ac7ba30bc51d6fa317dfa838d26))


### Docs

* lead the README with what sprint-review adds over asking Claude directly ([#72](https://github.com/guuskeunen/sprint-review/issues/72)) ([ed1beeb](https://github.com/guuskeunen/sprint-review/commit/ed1beeb7d919ca83549dc027ead756358e8fd0c0))
* mcprush and M8ven badges in the README ([#50](https://github.com/guuskeunen/sprint-review/issues/50)) ([0831023](https://github.com/guuskeunen/sprint-review/commit/0831023319656aa3a4fc9dba73aa41887ca23d8f))
* mcpservers.org badge and absolute README links ([#48](https://github.com/guuskeunen/sprint-review/issues/48)) ([c3acdf7](https://github.com/guuskeunen/sprint-review/commit/c3acdf7cb0846fe82bc7cc785d8fb32fbedf560c))
* **n8n:** template setup notes for n8n's library, and n8n, Make and Zapier on the roadmap ([#70](https://github.com/guuskeunen/sprint-review/issues/70)) ([3333131](https://github.com/guuskeunen/sprint-review/commit/3333131b65e82d473357df85c4a15869d385a1c2))

## [0.5.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.4.2...sprint-review-v0.5.0) (2026-11-22)


### Added

* **deck:** a Download button on decks opened from a website ([eabe3e8](https://github.com/guuskeunen/sprint-review/commit/eabe3e856f1814a1a04842f91fbf26a60f4d8471))
* **mcp:** tool titles, behavior hints and fuller descriptions ([5daca57](https://github.com/guuskeunen/sprint-review/commit/5daca57ad04e43e05cf33167e311ed8498f0a245))
* **plugin:** a skill-only plugin in plugin/ for Anthropic's plugin directory ([a2c0090](https://github.com/guuskeunen/sprint-review/commit/a2c00901dd6df1ab28cea80ddde67f7b2a737451))


### Fixed

* **brand:** a website's own logo, not the first client logo on the page ([71e14d2](https://github.com/guuskeunen/sprint-review/commit/71e14d2ccb925c8e453389a465ed4eb8310460fb))
* **writer:** a short sprint headline about one change, and je/jij in Dutch ([6ada1a7](https://github.com/guuskeunen/sprint-review/commit/6ada1a7f197a74916566c230a9fc9c052218cfdc))


### Docs

* one real slide with a screenshot in the README instead of four text slides ([ac6eb7b](https://github.com/guuskeunen/sprint-review/commit/ac6eb7b6c32013db4dcfd6ccc45c50f66bb3769e))
* **plugin:** a privacy policy, linked from plugin.json ([5a9dc9a](https://github.com/guuskeunen/sprint-review/commit/5a9dc9a2eb04637035f262225b1a0d9283b40bf4))
* **plugin:** what the plugin reads, sends and keeps ([1410497](https://github.com/guuskeunen/sprint-review/commit/1410497598d8f73f1f55955f39396ad738597e21))

## [0.4.2](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.4.1...sprint-review-v0.4.2) (2026-11-22)


### Fixed

* **doctor:** playwright-core with the installed Chrome counts as Playwright ([82fa04f](https://github.com/guuskeunen/sprint-review/commit/82fa04f9c930d0a57b91391979e3ac433e661e9f))

## [0.4.1](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.4.0...sprint-review-v0.4.1) (2026-11-22)


### Fixed

* **deck:** a strip is scaled to fit its slide, never cropped or run into its points ([6a454aa](https://github.com/guuskeunen/sprint-review/commit/6a454aa0932ae5a1a1ff6e8631377cbffea9174c))
* **deck:** two cards use the slide's width; a title with two messages gets a warning ([8c4e5cf](https://github.com/guuskeunen/sprint-review/commit/8c4e5cf27eae7ca87b87855320d4c99b921275ee))
* **review:** a sprint past limits.commits says its first days are missing ([81db4c0](https://github.com/guuskeunen/sprint-review/commit/81db4c0946971ec13b580fd4fa8bd714d5bbb15e))
* **writer:** a long sprint is read across all of it, and what's left out is one check ([9820335](https://github.com/guuskeunen/sprint-review/commit/9820335a0903b07ed211dd0514b7df17db791f77))


### Docs

* a demo deck that shows every kind of slide, and a new animation for the README ([e50f98b](https://github.com/guuskeunen/sprint-review/commit/e50f98bbb6040db030fc6c4431b31f176c193427))
* link the Marketplace listing; remove the separate listing repo's files ([d7c2015](https://github.com/guuskeunen/sprint-review/commit/d7c2015db27ca6103cfe337de89f6fe52910975a))
* real decks from VS Code, Next.js, Supabase and Excalidraw, and what they found ([ac26a64](https://github.com/guuskeunen/sprint-review/commit/ac26a64d72d4c676e15858a9ef9a49b9b2482bed))
* what the open-source runs changed: long sprints, the commit limit, shallow clones ([2fd8283](https://github.com/guuskeunen/sprint-review/commit/2fd8283c1959e8fbe61deb937e32528071e30b71))

## [0.4.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.3.0...sprint-review-v0.4.0) (2026-11-22)


### Added

* component screenshots, embedded fonts, You asked, product cover and zoom ([336c2aa](https://github.com/guuskeunen/sprint-review/commit/336c2aa363f26a4bba8abe9012615c7e83857988))
* **deck:** fitting close-ups, strips across the slide, a clean cover, and the editor after a review ([e01b488](https://github.com/guuskeunen/sprint-review/commit/e01b488cca4080a686b10f069a9f53604793a2d1))
* **screens:** take today's pictures when a review is made; a login that lasts ([80119e5](https://github.com/guuskeunen/sprint-review/commit/80119e5b0c44c144191f517a963a53892097512e))


### Fixed

* **git:** a shallow clone that reaches back to before the sprint is fine ([3fe7ebe](https://github.com/guuskeunen/sprint-review/commit/3fe7ebee51d36d5c20c31b4c9c7ba3c4d299f737))

## [0.3.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.2.2...sprint-review-v0.3.0) (2026-11-22)


### Added

* **config:** the audience sets the deck's density; aliases for the presets ([4a913cf](https://github.com/guuskeunen/sprint-review/commit/4a913cf6f09afad3bae6255ab609b2fc67b00205))
* **deck:** a deck that tells the sprint as a story, by presentation rules ([56c2dc9](https://github.com/guuskeunen/sprint-review/commit/56c2dc9d2059ba2244c9c94ed403763b89aa051d))
* **deck:** frame what changed on the after picture; a motion budget ([d232c3b](https://github.com/guuskeunen/sprint-review/commit/d232c3b0ea9bf11ddc4b043485e43928786151c3))
* **deck:** last sprint we said; short video clips per screen ([fa0aacf](https://github.com/guuskeunen/sprint-review/commit/fa0aacf5137569c8e1dc7c2a332d6a64bd224533))
* **deck:** numbers show their change and a trend line ([9c2d5df](https://github.com/guuskeunen/sprint-review/commit/9c2d5df0289076d7f9dda9186ce235922c1bccb4))
* **deck:** the whole palette from the brand color, measured; type details ([129d363](https://github.com/guuskeunen/sprint-review/commit/129d363731eae28ac5b6dfbf23b8ad0f37a7f762))
* **roadmap:** read Now and Next roadmaps, in the audience's words ([94e98e0](https://github.com/guuskeunen/sprint-review/commit/94e98e017b8ba7fb97e6a039a966768e64b0e6b9))
* **screens:** dark-mode screenshots for the dark deck ([1916260](https://github.com/guuskeunen/sprint-review/commit/191626027b0017d16219f5005cab0f184cf61f92))


### Fixed

* **deck:** a list-like headline gets a warning; roadmap columns use the width ([3b40011](https://github.com/guuskeunen/sprint-review/commit/3b4001144cfb7bc25999516673c479ea34e9d22f))


### Docs

* how the deck is designed, the deck options, demo and benchmark ([7bd5811](https://github.com/guuskeunen/sprint-review/commit/7bd5811574389dbfb88daf62a72de27cc1fc4552))

## [0.2.2](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.2.1...sprint-review-v0.2.2) (2026-11-21)


### Fixed

* **security:** a git ref can no longer act as a git option; clear errors before any model call ([be3122a](https://github.com/guuskeunen/sprint-review/commit/be3122a4a7d0fefa5260eb1924767ce35329fbd4))
* **security:** keys stay on https and this machine; bounded downloads, parsing and unzipping; MCP stays in the project ([1d66f25](https://github.com/guuskeunen/sprint-review/commit/1d66f25ac755d7b837d66747c9e11db5c992922e))
* **security:** no script through review.json, labels or Markdown; real hashes only ([657b362](https://github.com/guuskeunen/sprint-review/commit/657b362ad289a55b77c7c9b1b34f264d6aecf57f))


### Docs

* delete branches once their pull request is merged ([88a0ab9](https://github.com/guuskeunen/sprint-review/commit/88a0ab9fdd8b016c528e800e583ddfceb2dca77a))
* what the security fixes guarantee ([2029c0b](https://github.com/guuskeunen/sprint-review/commit/2029c0b2bf41c4409b848590d063b8a41a8c76a8))

## [0.2.1](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.2.0...sprint-review-v0.2.1) (2026-11-21)


### Fixed

* Claude Opus and Sonnet 5.5 work again; strict tools; JSON mode when a model refuses tools ([3ac2059](https://github.com/guuskeunen/sprint-review/commit/3ac2059c49fc7948388a8a4db39b19555266f12b))
* no empty decks from a malformed answer; more room for thinking models ([cad3314](https://github.com/guuskeunen/sprint-review/commit/cad33147bc6d7c4cabb2f8b8d107ba32729c0679))


### Docs

* how to clear the image-size audit report that pptxgenjs brings ([2444b01](https://github.com/guuskeunen/sprint-review/commit/2444b017024d19bf6fefae3cf3426a72179e0aa2))
* verified models and benchmark results for Claude, GPT and Gemini ([426f270](https://github.com/guuskeunen/sprint-review/commit/426f27090074d1473d34e44254a99eab1cbc37e8))

## [0.2.0](https://github.com/guuskeunen/sprint-review/compare/sprint-review-v0.1.0...sprint-review-v0.2.0) (2026-11-21)


### Added

* Edit button in the deck, live view, readable brand colors, five label languages ([090b2fa](https://github.com/guuskeunen/sprint-review/commit/090b2fa0c9538250ba48698690a020bb15b87bb0))
* estimate what each run costs and keep a ledger ([7aba3cf](https://github.com/guuskeunen/sprint-review/commit/7aba3cfd167e66f74a87d3e3283b7124ad520ddb))
* show cost and website brand in the CLI and MCP server; fix render --pptx ([d4b9409](https://github.com/guuskeunen/sprint-review/commit/d4b9409030b09de33a5d901d3cd388e6e920a9dc))
* take the brand from a website with brand.from: https://... ([1ce7c6f](https://github.com/guuskeunen/sprint-review/commit/1ce7c6f3998ed000c8ef8f3c5dd3ac0d967c91e0))


### Fixed

* Gemini reviews no longer fail, and a cut-off answer says so ([a8c4062](https://github.com/guuskeunen/sprint-review/commit/a8c4062a0e279651248dd69ee54980dcaa83c157))
* no invented reasons, no features under the hood; score plain-language plumbing ([d276c88](https://github.com/guuskeunen/sprint-review/commit/d276c88811e0e88255b34471b6bd5fb748151ea8))


### Docs

* open the demo deck in a new tab from the website ([8463a47](https://github.com/guuskeunen/sprint-review/commit/8463a4732182627e79f7f0c470848c988dc8627c))
* website branding, cost tracking, live view and Edit button, languages, Gemini ([0437537](https://github.com/guuskeunen/sprint-review/commit/043753769c1bdb2f16f2a0b1ce8510f8cbc8d800))

## 0.1.0 (2026-11-19)

The first public release: the CLI, the GitHub Action, the MCP server and Claude Code plugin, the editor, PowerPoint export, nine model providers and the quality benchmark. The full feature list is in [the 0.1.0 release notes](docs/release-notes/v0.1.0.md).
