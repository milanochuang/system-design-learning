---
week: 2
title: Database Replication：主從複製、容錯與 Sharding
date: 2026-12-17
authors:
  - milanochuang
tags:
  - Replication
  - Primary／Replica
  - Failover
  - Replication Lag
  - HA Standby
  - N-1 容量規劃
  - Sharding
source:
---

# Database Replication：主從複製、容錯與 Sharding

> 整理自《System Design Interview》第 1 章 Database Replication 三頁（Figure 1-5、1-6），以及讀書時和 Claude 的問答：三頁詳解、工程師該補的知識、業界案例，以及後續追問的「為什麼要分主從」「N-1 是什麼」「HA standby 與 read replica 的差別」「Sharding 是什麼」。

這三頁的核心是：**把讀和寫拆開，用多份資料副本換取讀取擴展性與可用性，代價是資料一致性變複雜**。書裡把好處講得很清楚，代價幾乎只用一句話帶過，而實務上的難題多半就在那裡。

## 1. 三頁詳解

### 1.1 主從架構（Figure 1-5）

| 角色 | 職責 | 數量 |
| --- | --- | --- |
| Master（現在多稱 primary／leader） | 處理所有 INSERT／UPDATE／DELETE | 通常 1 台 |
| Slave（replica／follower） | 複製 primary 的資料，只提供讀取 | 通常多台 |

**為什麼有效？** 多數應用讀遠多於寫。假設每秒 10,000 次查詢，其中 95% 是讀：

- 單機要扛 10,000 QPS。
- 1 台 primary 加 3 台 replica 時，primary 約 500 寫，每台 replica 約 3,167 讀。

但每台 replica 也要重播那 500 個寫入。所以**加 replica 只能擴展讀，不能擴展寫**。寫入到頂時，要靠 sharding 或減少寫入。

**書中有四處要修正或補充：**

1. **「Master 只支援寫」不精確。** Primary 能讀也能寫，只是通常把讀分流出去。交易內的讀，以及需要最新資料的讀，常常仍走 primary。
2. **箭頭方向容易誤導。** 圖 1-5 和 1-6 有雙向箭頭，但主從複製的資料流是單向的：primary → replica。反向只有進度回報（ack）。
3. **「不用擔心資料遺失」過於樂觀。** 非同步複製下，primary 突然掛掉，尚未傳出的寫入就會遺失。
4. **Replication 不是 backup。** 誤下 `DELETE` 或 `DROP TABLE` 會很快同步到所有 replica。你仍需要備份和時間點還原（PITR）。

### 1.2 資料庫掛掉怎麼辦

**Replica 掛掉**比較簡單：讀取轉給其他 replica，再補一台新的。風險是連鎖故障：如果 3 台各跑 70%，掛 1 台後剩下 2 台要各扛 105%。所以容量要用 N-1 來估（見第 3 節）。

**Primary 掛掉**才是難題，failover 的每一步都有陷阱：

1. **偵測故障**：是真的掛了，還是網路慢？timeout 太短會誤判，太長則停機更久。
2. **選新 primary**：通常選資料最新的 replica，並靠多數決達成共識。
3. **隔離舊 primary（fencing）**：否則舊機恢復後繼續收寫入，就會出現兩個 primary，稱為 **split-brain**。
4. **切換流量**：更新連線端點、DNS 或 proxy。
5. **處理遺失或分歧的資料**：書中所說的「recovery scripts」，實際上常需要人工對帳。

書中提到的 multi-master 允許多處寫入，代價是要處理寫入衝突。Circular replication 則是節點串成環狀，一個節點斷掉就可能中斷傳遞。

### 1.3 完整架構（Figure 1-6）

一次請求的路徑是：DNS 查 IP → 連到 load balancer → 分到 Server 1 或 2 → 讀走 replica、寫走 primary。

```mermaid
flowchart LR
    U[使用者] -->|1. 查 IP| DNS[DNS]
    U -->|2. 連線| LB[Load Balancer]
    LB --> S1[Server 1]
    LB --> S2[Server 2]
    S1 -->|寫| P[(Primary)]
    S2 -->|寫| P
    S1 -->|讀| R1[(Replica 1)]
    S2 -->|讀| R2[(Replica 2)]
    P -.複製.-> R1
    P -.複製.-> R2
```

可以多想幾點：

- **誰決定讀寫走哪裡？** 圖中是 web server 自己判斷，也可以交給 ORM 或 proxy（如 ProxySQL、Pgpool-II）。
- **Web tier 能隨意加機器，是因為它無狀態。** 資料庫有狀態，所以難擴展得多。
- **圖中仍有單點**：load balancer 本身也要有備援，primary 則需要自動 failover。
- **下一步是 cache 和 CDN**，因為最便宜的查詢是根本沒打到資料庫的查詢。

## 2. 為什麼要有 primary／replica

這其實是兩個問題：為什麼要有多份資料，以及為什麼要分主從。

**為什麼要多份資料？** 因為只有一台資料庫時：

- **它掛了，服務就停了。** 有 replica 就能頂上，繼續運作。
- **所有查詢都擠在同一台。** 有 replica 就能分擔讀取，而多數應用正好讀遠多於寫。
- **使用者可能離它很遠。** Replica 可以放在靠近使用者的地區，讀取更快。

**那為什麼要分主從，不讓每台都能寫？** 為了避免衝突。假設庫存剩 1 件，A、B 兩台都能寫：

1. 甲在 A 台下單，A 把庫存改成 0。
2. 同一瞬間乙在 B 台下單，B 還沒收到 A 的更新，也把庫存改成 0。
3. 兩筆訂單都成功，但商品只有一件。

如果所有寫入都經過同一台 primary，它就能替寫入排出唯一的順序：甲先成功，乙再來時看到庫存是 0，就會失敗。Replica 只要照同樣的順序重播，最後就會得到相同的資料。

可以把 primary 想成文件的唯一正本，replica 是影本：要修改只能改正本，要閱讀則看哪份影本都行。影本可能晚一點才更新，這就是 replication lag。

所以 primary／replica 是一種取捨：**用「只有一台能寫」換來簡單的一致性，再用多台 replica 換來讀取效能與可用性**。代價是寫入量受限於一台機器，而且 replica 可能讀到稍舊的資料。

如果服務流量小，也能接受短暫停機，一台資料庫加上定期備份就夠了，不一定需要 replica。

## 3. 容量要用 N-1 來估

意思是：**規劃機器數量時，要假設其中一台已經壞了，剩下的仍然扛得住全部流量。** N 是機器總數，N-1 就是壞掉一台後剩下的數量。

3 台 replica 各跑 70%，總負載相當於 70% × 3 = 210%，也就是 2.1 台機器的工作量。

- **3 台都正常**：每台 70%，看起來很安全。
- **壞了 1 台**：210% ÷ 2 = 每台 105%，超過上限。

剩下的 2 台過載後會變慢，甚至跟著掛掉，最後一台就更撐不住。這就是連鎖故障：本來只壞一台，結果全倒。

所以平時每台的使用率要壓在這個上限以下：

```text
每台使用率上限 = (N-1) ÷ N × 單台可承受的最高使用率
```

假設單台最多只想跑到 80%，留一點緩衝給流量尖峰：

| Replica 數量 | 平時每台上限 | 壞 1 台後每台 |
| --- | --- | --- |
| 2 | 40% | 80% |
| 3 | 約 53% | 80% |
| 5 | 64% | 80% |
| 10 | 72% | 80% |

以 210% 的總負載來說，壞一台後還需要 210 ÷ 80 ≈ 2.6，也就是 3 台，所以總共要準備 **4 台**。

從表中也能看出，機器越多，為了容錯而閒置的比例越低，因為壞掉一台的負載會由更多台分攤。

你可能也會看到「**N+1**」這個說法，概念相同，只是 N 的定義不同：那裡的 N 是「剛好夠用的數量」，再多準備 1 台備援。上面的例子就是 3 + 1 = 4 台。

## 4. 同步與非同步複製

| 模式 | 何時回覆寫入成功 | 優點 | 代價 |
| --- | --- | --- | --- |
| 非同步 | Primary 寫完就回 | 快 | Failover 可能掉資料 |
| 半同步 | 至少 1 台 replica 收到 | 折衷 | 寫入多一趟網路延遲 |
| 同步 | 指定的 replica 都確認 | 最安全 | 慢，replica 故障可能卡住寫入 |

常見做法是同區放一台同步 standby 負責 HA，其他 read replica 用非同步。**HA standby 和 read replica 的目的不同**，面試常考。

### 4.1 HA standby 與 read replica

同樣是 primary 的副本，可以有兩種用途，而用途決定了該用哪種複製方式。

- **HA standby 是備胎**：HA 是 high availability（高可用性）。它平時待命，primary 掛掉時立刻接手。
- **Read replica 是分攤工作的幫手**：它平時就在服務讀取查詢，替 primary 減壓。

| | HA standby | Read replica |
| --- | --- | --- |
| 目的 | Primary 掛掉時接手 | 分擔讀取 |
| 最在意 | 資料不能少 | 速度快、能多加幾台 |
| 複製方式 | 通常同步 | 通常非同步 |
| 平時服務查詢嗎 | 傳統上不服務 | 服務 |
| 數量 | 通常 1 至 2 台 | 依讀取量增加 |

**為什麼 standby 用同步？** 它要接手成為新的 primary，所以必須擁有所有已回報成功的寫入。同步複製會等 standby 確認收到，才告訴使用者「寫入成功」。這樣 primary 就算下一秒掛掉，資料也還在。

**為什麼要放同區？** 因為每次寫入都要等它確認。同一個區域（region）內的來回通常只要幾毫秒以內，跨洲則可能超過 100 毫秒，每次寫入都會變慢。實務上會放在同區域的不同機房（availability zone），避免一個機房停電時兩台一起掛。

**為什麼 read replica 用非同步？** 如果有 10 台 replica，每次寫入都要等全部確認，速度就會被最慢的那台拖住，任何一台故障還可能卡住寫入。讀到稍舊的資料通常可以接受，所以不必等。

**面試常見的陷阱題**是：「我已經有 read replica 了，還需要 standby 嗎？」Read replica 可以在緊急時升級成 primary，但有兩個風險：

1. 它可能落後，尚未複製到的寫入會遺失。
2. 它本來就在扛讀取流量，升級後還要接下寫入，原本的讀取也得轉給別台，可能因此過載。

所以重要系統通常兩種都有。OpenAI 就是如此：一台持續同步的 hot standby 負責接手，另外近 50 台 read replica 負責讀取。

不過這條界線不是絕對的，有些雲端服務的 standby 也能同時服務讀取。回答時先講清楚兩者目的不同，再補充這一點會更完整。

## 5. Replication lag（最重要）

典型 bug：使用者改了名字，寫入 primary，重新整理時讀到落後的 replica，看到舊名字。這違反了 **read-your-own-writes**。

解法由簡到繁：

1. 寫入後幾秒內，該使用者的讀取都走 primary。
2. 關鍵讀取（付款、權限）固定走 primary。
3. 記錄寫入時的 log 位置（LSN），等 replica 追上再讀。

GitLab 用的是第三種：它把寫入位置的 LSN 存在 Redis，replica 追上就立刻解除綁定，最長 30 秒。

## 6. Sharding（分片）

**Sharding 是把一份太大的資料切成好幾塊，分別放在不同的資料庫上，每台只負責自己那一塊。** 每一塊就叫一個 shard。

| | Replication | Sharding |
| --- | --- | --- |
| 每台存什麼 | 同一份完整資料 | 不同的一部分資料 |
| 比喻 | 同一本書影印多份 | 百科全書拆成好幾冊 |
| 解決什麼 | 讀取量、可用性 | **寫入量、資料量** |

加 replica 無法擴展寫入，因為每台都要重播所有寫入。Sharding 則讓寫入分散：切成 4 個 shard，理想情況下每台只處理約四分之一的寫入。

**怎麼決定資料放哪一台？** 選一個欄位當 **shard key**，例如 `user_id`，再用規則計算位置：

```text
shard = hash(user_id) % 4
```

同一個使用者的資料都會落在同一台，查詢時也就知道該去哪台找。實務上通常不會直接除以機器數，因為從 4 台變 5 台時，大部分資料都得搬家。常見做法是 consistent hashing，或先切成許多邏輯分片，再分配給機器。

**Shard key 選不好會很痛苦：**

- **熱點**：用日期切，今天的寫入會全部集中在同一台。
- **查詢要問遍所有 shard**：用 `user_id` 切，卻要查「全站最熱門的文章」，就得每台都問再合併。

**Sharding 的代價：**

- 跨 shard 的 JOIN 和交易變得困難。
- 資料分布不均時要重新搬移。
- 備份、改 schema、維運都變成多台的工作。

所以它通常是**最後手段**，先試過優化查詢、升級機器、cache 和 replica 再說。OpenAI 沒有對主要的 PostgreSQL 做 sharding，Figma 則是單張表大到別無選擇才做。

兩者也常一起用：每個 shard 各有自己的 primary 和 replica，這樣既能擴展寫入，某台掛掉時也有人接手。

RAG 也會碰到同樣的概念：向量太多、一台放不下時，vector database 會把索引切成多個 shard，查詢時每個 shard 各找出 top-k，再合併排序出最後的 top-k。

## 7. 其他必懂概念

- **RPO／RTO**：最多能掉多少資料、最多能停多久。這兩個數字決定你該選哪種複製方式。
- **CAP／PACELC**：網路分割時，要在一致性與可用性之間取捨；平時則是在延遲與一致性之間取捨。
- **Connection pooling**：PostgreSQL 每個連線是一個 process，web server 一多，連線常比 CPU 先用完。
- **擴展順序**：優化查詢與索引 → 升級機器 → cache → read replica → 依功能拆庫 → sharding。越後面越難回頭。

### AI 工程師的角度

- **RAG 的索引也是一種 replica。** 來源文件更新後，embedding 和 vector index 也會落後。該監控「文件更新到可被檢索」的時間。
- **權限和刪除不能容忍延遲。** 文件撤銷權限後若仍能被檢索到，就是資安問題。
- **Agent 很容易踩到 read-your-writes。** 一個 tool 剛寫入，下一個 tool 就從 replica 讀到舊狀態，LLM 可能誤判失敗而重複執行。寫入要設計成 idempotent，並讓 agent 的後續讀取走 primary。
- **不要在等 LLM 回應時握著 DB 連線或交易。** LLM 動輒數秒到數十秒，會很快耗盡 connection pool。
- **隔離工作負載。** 批次 embedding、評估和分析查詢，不該和線上流量共用 replica。
- **Databricks Lakebase 的 replica 概念不同。** 新增 replica 只是多掛一個運算節點到既有儲存上，不必複製整份資料。

## 8. 業界案例與決策過程

### 8.1 OpenAI：單一 primary 撐起 ChatGPT

**處境**：8 億使用者、每秒數百萬次查詢，背後是一台 primary 加近 50 台 read replica。

**為什麼不 sharding？** 改造既有應用牽涉數百個 endpoint，可能耗時數月到數年；負載又以讀為主，現有架構還有餘裕。

**他們的做法：**

- **替 primary 減壓**：容易切分的重寫入負載移到 Azure Cosmos DB 等系統，主資料庫也不再接受新表。
- **避免單點**：primary 配一台持續同步的 hot standby，各區 replica 也預留容量。
- **防止 cache 失效風暴**：同一個 key 失效時，只放一個請求去查資料庫。
- **連線池**：導入 PgBouncer 後，測試中的平均建連時間從 50 ms 降到 5 ms。

**代價**：寫入仍是弱點。過去 12 個月唯一的 PostgreSQL SEV-0，發生在 ImageGen 爆紅、寫入量暴增逾 10 倍時。

> **啟示**：先確認瓶頸是讀還是寫。讀多寫少時，簡單架構可以撐得比想像中遠。

### 8.2 GitHub 2018：43 秒斷線換來 24 小時事故

這是書中「promoting a new master is more complicated」的真實版本。

1. 更換光纖設備，造成美東網路中斷 43 秒。
2. 自動 failover 工具 Orchestrator 的美西與雲端節點形成多數，把 primary 切到美西。
3. 美東留有未複製的寫入，美西又收了 30 至 40 分鐘的新寫入，兩邊因此分歧，無法安全切回。

| 選項 | 好處 | 壞處 |
| --- | --- | --- |
| 盡快切回美東 | 較快恢復 | 丟失美西的新寫入 |
| 保留美西資料，從備份重建美東 | 保住資料 | 長時間服務降級 |

GitHub 選了後者，並暫停 webhook 和 Pages 建置來保護資料，最後服務降級 24 小時 11 分鐘。恢復期間，數十台 replica 落後數小時，使用者會讀到不一致的資料。

**事後改善**：禁止 Orchestrator 跨區提升 primary，並投入故障注入與混沌工程。

> **啟示**：Failover 工具「照設計運作」不等於結果正確。跨區自動切換要先確認應用程式受得了延遲。

### 8.3 Figma：replica 不夠用之後

**演進**：2020 年還是單一 Postgres，到 2022 年底已有 cache、read replica 和約十二個依功能拆分的資料庫。

**為什麼還是不夠？** 部分表達到數 TB、數十億列，寫入最重的表即將超過 RDS 的 IOPS 上限，而依功能拆庫無法切開單一張表。此外，有些讀取對 replication lag 敏感，也不能全移到 replica。

| 選項 | 結論 |
| --- | --- |
| CockroachDB、TiDB、Spanner、Vitess | 只剩數月緩衝，遷移風險太高，也會失去既有的 RDS 經驗 |
| NoSQL | 後端幾乎要重寫 |
| 在 RDS Postgres 上自建 sharding | **採用**，但縮小範圍，例如不做跨 shard 的原子交易 |

**如何降低風險**：先做 logical sharding，用 view 讓應用以為已經分片，按百分比放量且可快速回退，驗證後才真正搬資料。第一張表花了約九個月，2023 年 9 月上線，切換時 primary 約有十秒部分不可用。

> **啟示**：最佳方案取決於剩餘時間、團隊專長和能否回退，不只看技術優劣。

### 8.4 三個案例放在一起看

| | 瓶頸 | 選擇 | 接受的代價 |
| --- | --- | --- | --- |
| OpenAI | 讀取 | 單 primary 加大量 replica | 寫入暴增時脆弱 |
| GitHub | 跨區故障 | 資料完整優先 | 超過 24 小時降級 |
| Figma | 單表的寫入與大小 | 自建 sharding | 開發成本高、功能受限 |

### 參考資料

- [OpenAI：Scaling PostgreSQL](https://openai.com/index/scaling-postgresql/)
- [GitHub：October 21 post-incident analysis](https://github.blog/news-insights/company-news/oct21-post-incident-analysis/)
- [Figma：How Figma's databases team lived to tell the scale](https://www.figma.com/blog/how-figmas-databases-team-lived-to-tell-the-scale/)
- [ByteByteGo：100x scaling — how Figma scaled its databases](https://blog.bytebytego.com/p/100x-scaling-how-figma-scaled-its)
- [GitLab：Database load balancing](https://docs.gitlab.com/ee/development/database/load_balancing.html)
- [Databricks：Rethinking read replicas（Lakebase）](https://www.databricks.com/blog/rethinking-read-replicas-lakebase-architecture)

## 關鍵結論

1. 加 replica 只能擴展讀，不能擴展寫；寫入到頂要靠 sharding 或減少寫入。
2. 只讓 primary 寫，是用寫入上限換取簡單的一致性；replica 可能讀到舊資料（replication lag）。
3. Replication 不是 backup；誤刪會同步到所有 replica。
4. Failover 最難的是偵測、fencing 與處理分歧資料；容量要用 N-1 估。
5. HA standby（同步、備胎）和 read replica（非同步、分攤讀取）目的不同，重要系統兩種都要。
6. Sharding 是擴展寫入與資料量的最後手段，shard key 決定成敗。

## 自我檢測

1. 為什麼加 10 台 replica 無法解決寫入瓶頸？
2. 使用者發文後看不到自己的文章，可能原因和三種解法是什麼？
3. 有了 replica，為什麼還需要 backup？
4. 你的 RAG 系統中，哪些讀取可以容忍舊資料，哪些不行？
