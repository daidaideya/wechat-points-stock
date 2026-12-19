import { expect, test } from '@playwright/test'

const desktopRoutes = [
  ['/dashboard', '仪表盘'],
  ['/programs', '小程序列表'],
  ['/apps', 'APP列表'],
  ['/programs/demo', '小程序详情'],
  ['/users', '用户管理'],
  ['/points', '积分总览'],
  ['/stock', '库存管理'],
  ['/qinglong-crons', '青龙定时'],
  ['/settings', '系统设置'],
  ['/settings?section=qinglong', '系统设置'],
  ['/settings?section=bark', '系统设置'],
  ['/settings?section=database', '系统设置'],
]

function mockJson(route, data, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  })
}

async function installApiMock(page, options = {}) {
  await page.route('**/api/v1/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    const apiPath = pathname.replace(/^\/api\/v1/, '')

    if (apiPath === '/access/status') {
      await mockJson(route, { enabled: false, authenticated: false })
      return
    }

    if (apiPath === '/stock/center' && options.stockCenter) {
      await mockJson(route, options.stockCenter)
      return
    }

    if (apiPath === '/qinglong/crons' && options.qinglongCrons) {
      await mockJson(route, options.qinglongCrons)
      return
    }

    if (apiPath === '/programs' && options.programsList) {
      await mockJson(route, options.programsList)
      return
    }

    if (apiPath === '/accounts' && options.accounts) {
      await mockJson(route, options.accounts)
      return
    }

    if (/^\/programs\/[^/]+$/.test(apiPath) && options.programDetail) {
      await mockJson(route, options.programDetail)
      return
    }

    if (/^\/programs\/[^/]+\/stock$/.test(apiPath) && options.programStock) {
      await mockJson(route, options.programStock)
      return
    }

    // Keep the smoke test deterministic and data-independent. Empty but valid
    // payloads exercise the real Vue route/component lifecycle without a
    // running SQLite database or QingLong instance.
    await mockJson(route, {
      items: [],
      total: 0,
      page: 1,
      has_more: false,
      available_tags: [],
      summary: {},
      failed: [],
      updated: 0,
    })
  })
}

function collectBrowserIssues(page) {
  const issues = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      issues.push(`console ${message.type()}: ${message.text()}`)
    }
  })
  page.on('pageerror', (error) => {
    issues.push(`pageerror: ${error.message}`)
  })
  return issues
}

test.beforeEach(async ({ page }) => {
  await installApiMock(page)
})

test('desktop primary routes render their page shell without browser errors', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  for (const [path, title] of desktopRoutes) {
    await page.goto(`/app${path}`)
    await expect(page.locator('main.page-content')).toBeVisible()
    await expect(page.locator('header.top-header h1')).toHaveText(title)
    await expect(page.locator('.route-view-frame')).toBeVisible()
    await page.waitForLoadState('networkidle')
  }

  expect(issues).toEqual([])
})

test('program detail renders overview, ranking and stock data', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    programDetail: {
      program_id: 'demo',
      program_name: '示例详情小程序',
      is_favorite: true,
      tags: ['积分', '热门'],
      note: '详情页备注',
      last_update_time: '2026-09-19T02:20:00Z',
      ranking: [
        {
          nickname: '排行用户',
          wechat_id: 'wx-ranking',
          device: 'iPhone',
          points: 888,
          report_time: '2026-09-19T02:20:00Z',
        },
      ],
    },
    programStock: {
      max_user_points: 999,
      max_user_cash: 12.5,
      products: [{ product_name: '真实详情商品', points: 300, cash: 9.9, stock: 2 }],
    },
  })

  await page.goto('/app/programs/demo')
  await expect(page.locator('h1.detail-title')).toHaveText('示例详情小程序')
  await expect(page.locator('.favorite-chip')).toHaveText('已收藏')
  await expect(page.locator('.info-tag-row')).toContainText('积分')
  await expect(page.locator('.info-note')).toHaveText('详情页备注')
  await expect(page.getByText('积分排行榜', { exact: true })).toBeVisible()
  await expect(page.getByText('排行用户', { exact: true })).toBeVisible()
  await expect(page.getByText('库存详情', { exact: true })).toBeVisible()
  await expect(page.getByText('真实详情商品', { exact: true })).toBeVisible()
  await expect(page.getByText('¥12.5', { exact: true })).toBeVisible()

  expect(issues).toEqual([])
})

test('program list dialogs render API data and close cleanly', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    programsList: {
      items: [
        {
          program_id: 'demo',
          program_name: '弹窗详情小程序超长名称用于验证卡片完整显示',
          is_favorite: false,
          tags: ['积分'],
          note: '弹窗备注',
          has_stock: true,
          product_count: 2,
          redeemable_product_count: 1,
          max_user_points: 6310,
          stock_change: { added_count: 138, removed_count: 1 },
          last_update_time: '2026-09-19T02:20:00Z',
        },
      ],
      total: 1,
      page: 1,
      has_more: false,
      available_tags: ['积分'],
    },
    programDetail: {
      program_id: 'demo',
      program_name: '弹窗详情小程序超长名称用于验证卡片完整显示',
      is_favorite: true,
      tags: ['积分', '热门'],
      note: '详情弹窗备注',
      last_update_time: '2026-09-19T02:20:00Z',
      has_stock: true,
      ranking: [{ nickname: '弹窗排行用户', wechat_id: 'wx-dialog', points: 888 }],
    },
    programStock: {
      product_count: 1,
      max_user_points: 999,
      max_user_cash: 12.5,
      products: [{ product_name: '弹窗库存商品', points: 300, cash: 9.9, stock: 2 }],
    },
  })

  await page.goto('/app/programs')
  const programCard = page.locator('.showcase-card').first()
  await expect(programCard).toBeVisible()
  await expect(programCard).toContainText('弹窗详情小程序超长名称用于验证卡片完整显示')
  const programTitle = programCard.locator('.showcase-card-title')
  await expect(programTitle).toHaveCSS('white-space', 'normal')
  await expect(programTitle).toHaveCSS('overflow-wrap', 'anywhere')
  await expect(programTitle).toHaveCSS('text-overflow', 'clip')
  await expect(programTitle).toHaveCSS('overflow', 'visible')
  await expect(programCard).toHaveCSS('padding', '22px')
  await expect(programCard).toHaveCSS('border-radius', '24px')
  // 卡片展示可兑换商品数，不再展示 +138 / -1 库存变动数字
  await expect(programCard.locator('.stock-count-value')).toHaveText('2')
  await expect(programCard.locator('.redeemable-count-value')).toHaveText('1')
  await expect(programCard.locator('.metric-change-chip')).toHaveCount(0)
  await expect(programCard).not.toContainText('+138')
  await expect(programCard).not.toContainText('-1')
  await expect(page.locator('.showcase-grid')).toHaveCSS('display', 'grid')

  await page.getByTitle('编辑备注').click()
  const noteDialog = page.locator('.showcase-dialog').filter({ hasText: '维护小程序备注' })
  await expect(noteDialog).toBeVisible()
  await noteDialog.getByRole('textbox').fill('更新后的备注')
  await noteDialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(noteDialog).toBeHidden()

  await page.getByTitle('编辑标签').click()
  const tagsDialog = page.locator('.showcase-tags-dialog')
  await expect(tagsDialog).toBeVisible()
  await tagsDialog.getByPlaceholder('输入自定义标签后点击添加').fill('新标签')
  await tagsDialog.getByRole('button', { name: '添加', exact: true }).click()
  await tagsDialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(tagsDialog).toBeHidden()

  await page.getByTitle('查看详情').click()
  const detailDialog = page.locator('.showcase-detail-dialog')
  await expect(detailDialog).toBeVisible()
  await expect(detailDialog).toContainText('弹窗排行用户')
  await detailDialog.getByRole('button', { name: '关闭' }).click()
  await expect(detailDialog).toBeHidden()

  await page.locator('.showcase-card .showcase-icon-button[title="查看库存"]').click()
  const stockDialog = page.locator('.showcase-stock-dialog')
  await expect(stockDialog).toBeVisible()
  await expect(stockDialog).toContainText('弹窗库存商品')
  await stockDialog.locator('.el-dialog__headerbtn').click()
  await expect(stockDialog).toBeHidden()

  expect(issues).toEqual([])
})

test('mobile ranking keeps only nickname, device and points columns', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    programsList: {
      items: [
        {
          program_id: 'mobile-ranking-program',
          program_name: '手机排行小程序',
          is_favorite: false,
          tags: [],
          note: '',
          has_stock: false,
          last_update_time: '2026-09-19T02:20:00Z',
        },
      ],
      total: 1,
      page: 1,
      has_more: false,
      available_tags: [],
    },
    programDetail: {
      program_id: 'mobile-ranking-program',
      program_name: '手机排行小程序',
      is_favorite: false,
      tags: ['手机标签'],
      note: '手机备注',
      has_stock: false,
      last_update_time: '2026-09-19T02:20:00Z',
      ranking: [
        {
          nickname: '手机排行用户',
          wechat_id: 'wx-mobile-ranking',
          device: 'Pixel 8',
          points: 888,
          cash: 12.5,
          report_time: '2026-09-19T02:20:00Z',
        },
      ],
    },
  })

  await page.goto('/app/programs')
  await page.locator('.mobile-text-action.detail-action').click()

  const detailDialog = page.locator('.showcase-detail-dialog')
  await expect(detailDialog).toBeVisible()
  await expect(detailDialog.locator('.points-ranking-mobile')).toBeVisible()
  await expect(detailDialog.locator('.ranking-list')).toBeVisible()
  await expect(detailDialog.locator('.ranking-row')).toHaveCount(1)

  // 手机端排行只显示昵称、设备、积分三列内容
  const rankingRow = detailDialog.locator('.ranking-row').first()
  await expect(rankingRow.locator('.ranking-name')).toHaveText('手机排行用户')
  await expect(rankingRow.locator('.ranking-device')).toHaveText('Pixel 8')
  await expect(rankingRow.locator('.ranking-points strong')).toHaveText('888')
  await expect(rankingRow.locator('.ranking-rank')).toHaveText('1')
  await expect(rankingRow.locator('.ranking-rank')).toHaveClass(/is-gold/)
  await expect(detailDialog).not.toContainText('wx-mobile-ranking')
  await expect(detailDialog).not.toContainText('¥12.5')

  // 手机端摘要只保留「最近更新」，去掉 program_id / 标签数量 / 最高用户积分
  await expect(detailDialog.locator('.stock-summary-card')).toHaveCount(1)
  await expect(detailDialog.locator('.stock-summary-card').first()).toContainText('最近更新')
  await expect(detailDialog).not.toContainText('program_id')
  await expect(detailDialog).not.toContainText('标签数量')
  await expect(detailDialog).not.toContainText('最高用户积分')

  // 手机端顺序：备注 → 积分排行榜 → 标签栏；备注卡片随文字自适应高度
  await expect(detailDialog.locator('.detail-note-card')).toContainText('手机备注')
  await expect(detailDialog.locator('.detail-tag-card')).toContainText('手机标签')
  const mobileLayout = await detailDialog.evaluate((dialog) => {
    const noteCard = dialog.querySelector('.detail-note-card')
    const rankingPanel = dialog.querySelector('.stock-table-panel')
    const tagCard = dialog.querySelector('.detail-tag-card')
    const note = noteCard.getBoundingClientRect()
    const ranking = rankingPanel.getBoundingClientRect()
    const tag = tagCard.getBoundingClientRect()
    return {
      noteMinHeight: getComputedStyle(noteCard).minHeight,
      noteBeforeRanking: note.bottom <= ranking.top + 1,
      tagAfterRanking: tag.top >= ranking.bottom - 1,
    }
  })
  expect(mobileLayout.noteMinHeight).toBe('0px')
  expect(mobileLayout.noteBeforeRanking).toBe(true)
  expect(mobileLayout.tagAfterRanking).toBe(true)

  expect(issues).toEqual([])
})

test('mobile stock dialog hides summary cards and renders product cards', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    programsList: {
      items: [
        {
          program_id: 'mobile-stock-program',
          program_name: '手机库存小程序',
          is_favorite: false,
          tags: [],
          note: '',
          has_stock: true,
          last_update_time: '2026-09-19T02:20:00Z',
        },
      ],
      total: 1,
      page: 1,
      has_more: false,
      available_tags: [],
    },
    programStock: {
      program_id: 'mobile-stock-program',
      product_count: 2,
      max_user_points: 999,
      max_user_cash: 12.5,
      stock_change: { added_count: 0, removed_count: 0 },
      changed_products: [],
      products: [
        { product_id: 'p1', product_name: '手机可兑换商品', points: 100, cash: 3.5, stock: 8 },
        { product_id: 'p2', product_name: '手机不可兑换商品', points: 2000, cash: 0, stock: 0 },
      ],
    },
  })

  await page.goto('/app/programs')
  await page.locator('.mobile-text-action.stock-action').click()

  const stockDialog = page.locator('.showcase-stock-dialog')
  await expect(stockDialog).toBeVisible()

  // 手机端概览大卡全部隐藏，关键数字保留在顶部徽标
  await expect(stockDialog.locator('.stock-summary-grid')).toHaveCount(0)
  await expect(stockDialog).not.toContainText('当前商品数量')
  await expect(stockDialog).not.toContainText('当前最高用户积分')
  await expect(stockDialog).not.toContainText('当前最高用户现金')
  await expect(stockDialog).not.toContainText('较昨日新增商品')
  await expect(stockDialog).not.toContainText('较昨日下架商品')

  // 在架商品改为卡片列表
  const productCards = stockDialog.locator('.stock-product-card')
  await expect(productCards).toHaveCount(2)
  await expect(productCards.nth(0).locator('.stock-product-name')).toHaveText('手机可兑换商品')
  await expect(productCards.nth(0).locator('.stock-product-tag.is-redeemable')).toHaveText('可兑换')
  await expect(productCards.nth(0).locator('.stock-product-tag.is-stock')).toHaveText('库存 8')
  await expect(productCards.nth(1).locator('.stock-product-name')).toHaveText('手机不可兑换商品')
  await expect(productCards.nth(1).locator('.stock-product-tag.is-out')).toHaveText('库存 0')

  expect(issues).toEqual([])
})

test('program cards keep long names readable in a narrow grid', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.setViewportSize({ width: 960, height: 900 })
  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    programsList: {
      items: [
        {
          program_id: 'narrow-layout-program',
          program_name: '顾家家居会员俱乐部超长名称',
          is_favorite: false,
          tags: ['全品类'],
          note: '窄卡片完整显示',
          has_stock: false,
          last_update_time: '2026-09-19T02:20:00Z',
        },
      ],
      total: 1,
      page: 1,
      has_more: false,
      available_tags: ['全品类'],
    },
  })

  await page.goto('/app/programs')
  const programCard = page.locator('.showcase-card').first()
  const programTitle = programCard.locator('.showcase-card-title')
  await expect(programTitle).toHaveText('顾家家居会员俱乐部超长名称')

  const layout = await programCard.evaluate((card) => {
    const title = card.querySelector('.showcase-card-title')
    const titleLine = card.querySelector('.showcase-card-title-line')
    const titleStyle = getComputedStyle(title)
    const titleLineStyle = getComputedStyle(titleLine)
    return {
      cardWidth: card.getBoundingClientRect().width,
      titleWidth: title.getBoundingClientRect().width,
      titleText: title.textContent,
      titleLineDisplay: titleLineStyle.display,
      titleLinePaddingTop: titleLineStyle.paddingTop,
      titleOverflow: titleStyle.overflow,
      titleTextOverflow: titleStyle.textOverflow,
    }
  })

  expect(layout.cardWidth).toBeLessThan(220)
  expect(layout.titleWidth).toBeGreaterThan(100)
  expect(layout.titleText).toBe('顾家家居会员俱乐部超长名称')
  expect(layout.titleLineDisplay).toBe('block')
  expect(layout.titleLinePaddingTop).not.toBe('0px')
  expect(layout.titleOverflow).toBe('visible')
  expect(layout.titleTextOverflow).toBe('clip')
  expect(issues).toEqual([])
})

test('Users empty form keeps the dialog open and shows validation feedback', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.goto('/app/users')
  await page.getByRole('button', { name: '新增用户' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  await expect(dialog).toHaveAttribute('aria-label', '新增用户')
  await expect(page.getByRole('textbox', { name: '微信号' })).toBeVisible()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('微信号不能为空')).toBeVisible()
  await expect(dialog).toBeVisible()
  await page.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: '新增用户' })).toBeFocused()

  expect(issues).toEqual([])
})

test('Points account data opens and closes both detail drawers', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.route('**/api/v1/points', async (route) => {
    await mockJson(route, {
      items: [
        {
          account: {
            nickname: '测试账号',
            wechat_id: 'wx-test',
            phone: '13800000000',
            device: 'iPhone',
          },
          active_program_count: 1,
          points: [
            {
              program_id: 'program-1',
              program_name: '积分小程序',
              points: 100,
              cash: 2,
              diff: 5,
              cash_diff: 0.5,
              report_time: '2026-09-19T10:00:00+08:00',
            },
            {
              program_id: 'unregistered-1',
              program_name: '未注册小程序',
              points: '未注册',
              cash: '未注册',
              diff: 0,
              cash_diff: 0,
              report_time: '2026-09-19T10:00:00+08:00',
            },
          ],
        },
      ],
    })
  })

  await page.goto('/app/points')
  await expect(page.getByRole('heading', { name: '测试账号' })).toBeVisible()
  await expect(page.getByText('积分小程序', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '查看明细' }).click()
  const detailDrawer = page.locator('.points-detail-drawer')
  await expect(detailDrawer).toBeVisible()
  await expect(detailDrawer.getByRole('heading', { name: '测试账号' })).toBeVisible()
  await expect(detailDrawer.getByText('积分小程序', { exact: true })).toBeVisible()
  await detailDrawer.getByRole('button', { name: '关闭' }).click()
  await expect(detailDrawer).toBeHidden()

  await page.locator('.points-icon-button').click()
  const unregisteredDrawer = page.locator('.points-unregistered-drawer')
  await expect(unregisteredDrawer).toBeVisible()
  await expect(unregisteredDrawer.getByRole('heading', { name: '未注册小程序' })).toBeVisible()
  await expect(
    unregisteredDrawer.locator('.points-unregistered-card').getByText('未注册小程序', { exact: true }),
  ).toHaveCount(1)
  await unregisteredDrawer.getByRole('button', { name: '关闭' }).click()
  await expect(unregisteredDrawer).toBeHidden()

  expect(issues).toEqual([])
})

test('stock cards keep their metrics readable in a narrow desktop grid', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.setViewportSize({ width: 1120, height: 900 })
  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    stockCenter: {
      items: [
        {
          id: 1,
          product_id: 'layout-product-1',
          product_name: '窄屏布局回归商品',
          program_id: 'layout-program',
          program_name: '布局回归小程序',
          points: 120,
          cash: 3.5,
          stock: 8,
          max_user_points: 999,
          max_user_cash: 3.5,
        },
        {
          id: 2,
          product_id: 'layout-product-2',
          product_name: '窄屏布局回归商品二',
          program_id: 'layout-program',
          program_name: '布局回归小程序',
          points: 2930,
          cash: 0,
          stock: 2,
          max_user_points: 2930,
          max_user_cash: 0,
        },
      ],
      total: 2,
      page: 1,
      has_more: false,
      available_tags: [],
      summary: {
        totalProducts: 2,
        inStockProducts: 2,
        outOfStockProducts: 0,
        redeemableProducts: 2,
        pointsOnlyProducts: 1,
        mixedProducts: 1,
      },
    },
    programDetail: {
      program_id: 'layout-program',
      program_name: '布局回归小程序',
      auth_type: 'code',
      tags: [],
      note: '',
      has_stock: true,
      max_user_points: 999,
      ranking: [
        {
          nickname: '布局回归排行用户',
          wechat_id: 'wx-layout-ranking',
          device: 'Pixel 8',
          points: 999,
          cash: 3.5,
          report_time: '2026-09-19T02:20:00Z',
        },
      ],
    },
  })

  await page.goto('/app/stock')
  const cards = page.locator('.stock-gallery-item')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toBeVisible()
  const filterToolbarStyle = await page
    .locator('.stock-filter-toolbar')
    .first()
    .evaluate((element) => {
      const style = getComputedStyle(element)
      return { display: style.display, borderRadius: style.borderRadius, padding: style.padding }
    })
  expect(filterToolbarStyle.display).toBe('flex')
  expect(filterToolbarStyle.borderRadius).not.toBe('0px')
  expect(filterToolbarStyle.padding).not.toBe('0px')

  await cards.first().getByRole('button', { name: '查看详情' }).click()
  const rankingDialog = page.locator('.showcase-detail-dialog')
  await expect(rankingDialog).toBeVisible()
  await expect(rankingDialog).toContainText('积分排行榜')
  await expect(rankingDialog).toContainText('布局回归排行用户')
  await expect(page.locator('.stock-product-detail-drawer')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(rankingDialog).toBeHidden()

  const layouts = await cards.evaluateAll((elements) =>
    elements.map((card) => {
      const image = card.querySelector('.stock-gallery-image-wrap').getBoundingClientRect()
      const main = card.querySelector('.stock-gallery-main').getBoundingClientRect()
      const core = card.querySelector('.stock-gallery-core-row').getBoundingClientRect()
      const coreItems = [...card.querySelectorAll('.stock-gallery-core-item')].map((item) => {
        const rect = item.getBoundingClientRect()
        return { left: rect.left, right: rect.right, width: rect.width }
      })

      return {
        cardGrid: getComputedStyle(card).gridTemplateColumns,
        imageBottom: image.bottom,
        mainTop: main.top,
        mainWidth: main.width,
        coreWidth: core.width,
        coreItems,
      }
    }),
  )

  for (const layout of layouts) {
    expect(layout.cardGrid.split(' ')).toHaveLength(1)
    expect(layout.mainWidth).toBeGreaterThan(200)
    expect(layout.coreWidth).toBeGreaterThan(200)
    expect(layout.mainTop).toBeGreaterThanOrEqual(layout.imageBottom)
    expect(layout.coreItems.every((item) => item.width > 0)).toBe(true)
    expect(layout.coreItems[1].left).toBeGreaterThanOrEqual(layout.coreItems[0].right - 1)
    expect(layout.coreItems[2].left).toBeGreaterThanOrEqual(layout.coreItems[1].right - 1)
  }

  expect(issues).toEqual([])
})

test('QingLong cron rows render names and persist blacklist choices', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    qinglongCrons: {
      status: 'success',
      total: 2,
      items: [
        {
          id: 101,
          name: 'code版_积分同步任务',
          command: 'python /scripts/code/sync_points.py',
          schedule: '0 7 * * *',
          is_disabled: 0,
          is_system: 0,
          is_pinned: 0,
          earliest_minute: 420,
        },
        {
          id: 102,
          name: 'code版_库存同步任务',
          command: 'python /scripts/code/sync_stock.py',
          schedule: '30 7 * * *',
          is_disabled: 0,
          is_system: 0,
          is_pinned: 0,
          earliest_minute: 450,
        },
      ],
    },
  })

  await page.goto('/app/qinglong-crons')
  const rows = page.locator('.ql-cron-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0).locator('.ql-cron-name')).toHaveText('code版_积分同步任务')
  await expect(rows.nth(1).locator('.ql-cron-name')).toHaveText('code版_库存同步任务')
  await expect(rows.nth(0).locator('.ql-cron-command')).toHaveText('python /scripts/code/sync_points.py')
  await expect(rows.nth(1).locator('.ql-cron-command')).toHaveText('python /scripts/code/sync_stock.py')
  await expect(page.getByText('(未命名)', { exact: true })).toHaveCount(0)

  await rows.nth(0).getByRole('button', { name: '加入黑名单' }).click()
  await expect(rows.nth(0)).toHaveClass(/excluded/)
  await expect(rows.nth(0)).toContainText('黑名单')

  await page.reload()
  const reloadedRows = page.locator('.ql-cron-row')
  await expect(reloadedRows.nth(0)).toHaveClass(/excluded/)
  await expect(reloadedRows.nth(0).getByRole('button', { name: '移出黑名单' })).toBeVisible()

  expect(issues).toEqual([])
})

test('Users switches to readable cards when the content area is narrow', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.setViewportSize({ width: 1120, height: 900 })
  await page.unroute('**/api/v1/**')
  await installApiMock(page, {
    accounts: {
      items: [
        {
          wechat_id: 'wx-layout-1',
          nickname: '窄内容区用户',
          phone: '13800000000',
          device: 'iPhone',
          active_program_count: 3,
          active_app_count: 2,
        },
        {
          wechat_id: 'wx-layout-2',
          nickname: '第二个用户',
          phone: '',
          device: 'Android',
          active_program_count: 1,
          active_app_count: 0,
        },
      ],
    },
  })

  await page.goto('/app/users')
  const cards = page.locator('.users-mobile-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toBeVisible()
  await expect(cards.first().locator('.users-mobile-title')).toContainText('窄内容区用户')
  await expect(cards.first().locator('.users-mobile-meta-value').filter({ hasText: '13800000000' })).toBeVisible()
  await expect(page.locator('.users-desktop-table-wrap')).toBeHidden()

  const layout = await page.locator('.users-list-card').evaluate((card) => ({
    clientWidth: card.clientWidth,
    scrollWidth: card.scrollWidth,
    cardWidth: card.querySelector('.users-mobile-card').getBoundingClientRect().width,
  }))
  expect(layout.cardWidth).toBeLessThanOrEqual(layout.clientWidth)
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1)

  expect(issues).toEqual([])
})

test('settings mutations share one busy boundary', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.route('**/api/v1/settings/logs', async (route) => {
    if (route.request().method() === 'POST') {
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
    await mockJson(route, {})
  })

  await page.goto('/app/settings')
  const saveButton = page.getByRole('button', { name: '保存设置' })
  await saveButton.click()
  await expect(page.getByRole('button', { name: '刷新当前页' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '青龙联动' })).toBeDisabled()
  await expect(saveButton).toBeDisabled()
  await expect(saveButton).toBeEnabled({ timeout: 3000 })

  expect(issues).toEqual([])
})

test('mobile navigation opens and closes at the responsive breakpoint', async ({ page }) => {
  const issues = collectBrowserIssues(page)

  await page.setViewportSize({ width: 1120, height: 844 })
  await page.goto('/app/dashboard')
  await expect(page.locator('.mobile-topbar')).toBeHidden()
  await expect(page.locator('.desktop-sidebar')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.mobile-topbar')).toBeVisible()
  await expect(page.locator('.desktop-sidebar')).toBeHidden()

  await page.getByRole('button', { name: '打开主导航' }).click()
  await expect(page.locator('.mobile-nav-panel')).toBeVisible()
  await expect(page.getByText('用户管理', { exact: true }).last()).toBeVisible()
  await expect(page.getByRole('button', { name: '打开主导航' })).toHaveAttribute('aria-expanded', 'true')
  const firstNavItem = page.locator('.mobile-nav-panel .menu-item-anchor').first()
  const lastNavItem = page.locator('.mobile-nav-panel .menu-item-anchor').last()
  await expect(firstNavItem).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(lastNavItem).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(firstNavItem).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(page.locator('.mobile-nav-panel')).toBeHidden()
  await expect(page.getByRole('button', { name: '打开主导航' })).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('button', { name: '打开主导航' })).toBeFocused()

  expect(issues).toEqual([])
})
