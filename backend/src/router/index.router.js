import { Router } from "express";

import slugify from "slugify";
const router = Router();
import { prisma } from '../lib/prisma.js';
import { recordSale } from '../modules/finance/finance.service.js';
import { env } from '../config/env.js';
import jwt from 'jsonwebtoken';
import { notify } from '../utils/notify.js';

const getMyCart = async (userId) => {
  try {
    let cart = await prisma.cart.findUnique({
      where: { customerId: userId },
      include: {
        items: {
          include: {
            product: true,
          },
          orderBy: { id: 'desc' }
        }
      }
    });

    if (!cart) {
      cart = await prisma.cart.create({
        data: { customerId: userId },
        include: {
          items: {
            include: {
              product: true,
            }
          }
        }
      });
    }
    return cart

  } catch (error) {
    console.error("Lỗi lấy giỏ hàng:", error);
  }
};


router.post("/", async (req, res) => {
  try {
    const limit = 12;
    const requestedPage = Math.max(1, Number.parseInt(req.query.suggestPage, 10) || 1);
    const productInclude = {
      category: { select: { id: true, name: true, slug: true, imageUrl: true } },
      pictures: { select: { url: true } },
      tags: { select: { tag: true } },
    };
    const [featureProducts, suggestTotal] = await Promise.all([
      prisma.product.findMany({
        where: { status: "ACTIVE" },
        include: productInclude,
        orderBy: [{ sold: "desc" }, { createdAt: "desc" }, { id: "asc" }],
        take: 4,
      }),
      prisma.product.count({ where: { status: "ACTIVE" } }),
    ]);
    const suggestTotalPages = Math.max(1, Math.ceil(suggestTotal / limit));
    const suggestPage = Math.min(requestedPage, suggestTotalPages);
    const suggestProducts = await prisma.product.findMany({
      where: { status: "ACTIVE" },
      include: productInclude,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit,
      skip: (suggestPage - 1) * limit,
    });

    res.json({
      code: "success",
      message: "Lấy thành công",
      featureProducts,
      suggestProducts,
      featureTotalPages: 1,
      suggestTotalPages: Math.ceil(suggestTotal / limit),
    });
  } catch (err) {
    res.status(500).json({ code: "error", message: err.message });
  }
})

// src/utils/categoryTree.js
function buildCategoryTree(rows, parentID = null) {
  return rows
    .filter((r) => r.parentID === parentID)
    .map((r) => {
      const { parentID, ...rest } = r;
      return { ...rest, children: buildCategoryTree(rows, r.id) };
    });
}

router.post("/header/category/list", async (req, res) => {
  try {
    const rows = await prisma.category.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { products: true } },
        products: {
          where: { status: "ACTIVE" },
          select: {
            id: true,
            productName: true,
            slug: true,
            oldPrice: true,
            newPrice: true,
            stock: true,
            isFeature: true,
            pictures: { select: { url: true }, take: 1 },
          },
          orderBy: { createdAt: "desc" },
          take: 8,
        },
      },
    });
    const categories = buildCategoryTree(rows);

    res.json({ code: "success", categories });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/category/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({
        code: "error",
        message: "ID danh mục không hợp lệ",
      });
    }

    const activeCategories = await prisma.category.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        imageUrl: true,
        parentID: true,
      },
      orderBy: { name: "asc" },
    });

    const child = activeCategories.find((cat) => cat.id === id);
    if (!child) {
      return res.status(404).json({ code: "error", message: "Không tìm thấy danh mục" });
    }

    // Gom ID của danh mục hiện tại cùng toàn bộ danh mục con đang hoạt động
    const categoryIds = [id];
    for (let i = 0; i < categoryIds.length; i++) {
      for (const cat of activeCategories) {
        if (cat.parentID === categoryIds[i] && !categoryIds.includes(cat.id)) {
          categoryIds.push(cat.id);
        }
      }
    }

    const children = activeCategories.filter((cat) => cat.parentID === id);
    const parent = child.parentID === null
      ? null
      : activeCategories.find((cat) => cat.id === child.parentID) ?? null;

    const orderCondition = req.query.sort === "asc" || req.query.sort === "desc"
      ? [{ newPrice: req.query.sort }, { id: "asc" }]
      : [{ createdAt: "desc" }, { id: "asc" }];

    const baseWhere = {
      categoryId: { in: categoryIds },
      status: "ACTIVE",
    };

    const whereCondition = {
      ...baseWhere,
      ...(req.query.tag && req.query.tag !== "null"
        ? { tags: { some: { tag: req.query.tag } } }
        : {}),
    };

    // pagination
    let page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = 12;
    const total = await prisma.product.count({
      where: whereCondition,
    });
    const totalPage = Math.ceil(total / limit);
    if (totalPage > 0 && page > totalPage) page = totalPage;
    const skip = (page - 1) * limit;
    const pagination = {
      page,
      totalPage,
      total,
    };

    const [productList, tagRows] = await Promise.all([
      prisma.product.findMany({
        where: whereCondition,
        orderBy: orderCondition,
        take: limit,
        skip,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          pictures: { select: { url: true } },
          tags: { select: { tag: true } },
        },
      }),
      prisma.product_Tags.findMany({
        where: { product: baseWhere },
        select: { tag: true },
        distinct: ["tag"],
      }),
    ]);

    const uniqueTags = tagRows.map((row) => row.tag);

    return res.status(200).json({
      code: "success",
      message: "Lấy sản phẩm thành công",
      parent,
      children,
      productList,
      category: child,
      pagination,
      tags: uniqueTags,
    });
  } catch (error) {
    console.error("Lỗi khi lấy danh sách sản phẩm:", error);
    return res.status(500).json({
      code: "error",
      message: "Lỗi server nội bộ",
      error: error.message,
    });
  }
});

router.post("/product/detail/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({
        code: "error",
        message: "ID sản phẩm không hợp lệ",
      });
    }
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
        pictures: true,
        Comment: {
          where: { isActive: true },
          include: {
            User: {
              select: { id: true, fullName: true },
            },
          },
          orderBy: { createdAt: "desc" },
        }
      }
    });

    if (!product) {
      return res.status(404).json({ code: "error", message: "Không tìm thấy sản phẩm" });
    }

    return res.status(200).json({
      code: "success",
      message: "Lấy sản phẩm thành công",
      product,
    });
  } catch (error) {
    console.error("Lỗi khi lấy danh sách sản phẩm:", error);
    return res.status(500).json({
      code: "error",
      message: "Lỗi server nội bộ",
      error: error.message,
    });
  }
});

router.post("/cart/add", async (req, res) => {
  try {

    let { productID, quantity, currentCart } = req.body ?? {};
    productID=Number(productID);
    if (quantity <= 0) {
      res.json({
        code: "error",
        message: "Sản phẩm không hợp lệ",
      })
      return;
    }

    // Kiểm tra sản phẩm có thật
    const product = await prisma.product.findUnique({
      where: { id: productID },
      select: { id: true, productName: true, newPrice: true, oldPrice: true, stock: true, pictures: true, },
    });
    if (!product) {
      return res.status(404).json({ code: "error", message: "Sản phẩm không tồn tại" });
    }
    if (product.stock <= 0) {
      return res.status(400).json({ code: "error", message: "Sản phẩm đã hết hàng" });
    }
    let userId = null;
    const token = req.cookies.token;
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.userId;
      } catch (error) {
      }
    }
    // ==========================================
    // TRƯỜNG HỢP 1: KHÁCH VÃNG LAI (Chưa đăng nhập)
    // ==========================================
    if (!userId) {
      const cart = currentCart || [];
      const index = cart.findIndex(item => item.id == productID);

      if (index !== -1) {
        cart[index].quantity = Number(cart[index].quantity) + quantity;
        if (cart[index].quantity > product.stock) cart[index].quantity = product.stock;
      } else {
        cart.push({
          id: productID,
          productName: product.productName,
          newPrice: product.newPrice,
          oldPrice: product.oldPrice,
          quantity: quantity,
          image: product.pictures[0]?.url || "",
          selected: true,
        });
      }
      return res.json({ code: "success", message: "Đã thêm vào giỏ", currentCart: cart });
    }

    // ==========================================
    // TRƯỜNG HỢP 2: ĐÃ ĐĂNG NHẬP (Lưu vào Database)
    // ==========================================
    let userCart = await prisma.cart.findUnique({ where: { customerId: userId } });
    if (!userCart) {
      userCart = await prisma.cart.create({ data: { customerId: userId } });
    }

    // Kiểm tra sản phẩm đã có trong giỏ DB chưa
    const existingItem = await prisma.cartItem.findUnique({
      where: { cartId_productId: { cartId: userCart.id, productId: productID } }
    });

    if (existingItem) {
      let newQuantity = existingItem.quantity + quantity;
      if (newQuantity > product.stock) newQuantity = product.stock;

      await prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: newQuantity }
      });
    } else {
      await prisma.cartItem.create({
        data: {
          cartId: userCart.id,
          productId: productID,
          quantity: quantity
        }
      });
    }
    return res.json({ code: "success", message: "Đã thêm vào giỏ hàng" });
  } catch (err) {
    console.error("[cart/add] Lỗi:", err);
    return res.status(500).json({ code: "error", message: err.message });
  }

})

router.post("/cart/get", async (req, res) => {
  try {
    let userId = null;
    const token = req.cookies.token;

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.userId;
      } catch (error) {
      }
    }

    // ==========================================
    // TRƯỜNG HỢP 1: ĐÃ ĐĂNG NHẬP (Lấy từ Database)
    // ==========================================
    if (userId) {
      const userCart = await prisma.cart.findUnique({
        where: { customerId: userId },
        include: {
          items: {
            include: {
              product: {
                include: { pictures: true }
              }
            }
          }
        }
      });

      const formattedCart = userCart?.items.map(item => ({
        id: item.product.id,
        productName: item.product.productName,
        newPrice: item.product.newPrice,
        oldPrice: item.product.oldPrice,
        quantity: item.quantity,
        image: item.product.pictures[0]?.url ?? null, // Lấy ảnh
        stock: item.product.stock,
        selected: false,
      })) || [];

      return res.json({ code: "success", currentCart: formattedCart });
    }

    // ==========================================
    // TRƯỜNG HỢP 2: CHƯA ĐĂNG NHẬP (Lấy từ LocalStorage)
    // ==========================================
    const currentCart = req.body.currentCart || [];

    for (const p of currentCart) {
      const product = await prisma.product.findUnique({
        where: { id: p.id },
        include: { pictures: true }
      });
      if (product) {
        p.image = product.pictures[0]?.url ?? null;
        p.stock = product.stock;
      }
    }

    return res.json({
      code: "success",
      currentCart,
    });

  } catch (err) {
    console.error("[cart/get] Lỗi:", err);
    return res.status(500).json({ code: "error", message: err.message });
  }
});

router.post("/cart/remove", async (req, res) => {
  try {
    const { productId } = req.body;

    let userId = null;
    const token = req.cookies.token;
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.userId;
      } catch (error) { }
    }

    if (userId) {
      const userCart = await prisma.cart.findUnique({
        where: { customerId: userId }
      });

      if (userCart) {
        await prisma.cartItem.deleteMany({
          where: {
            cartId: userCart.id,
            productId: productId
          }
        });
      }
    }

    return res.json({ code: "success", message: "Đã xóa sản phẩm" });

  } catch (err) {
    console.error("[cart/remove] Lỗi:", err);
    return res.status(500).json({ code: "error", message: err.message });
  }
});

router.post("/cart/update", async (req, res) => {
  try {
    const { productId, quantity } = req.body;

    // Kiểm tra đăng nhập
    let userId = null;
    const token = req.cookies.token;
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        userId = decoded.userId;
      } catch (error) { }
    }

    if (userId) {
      const userCart = await prisma.cart.findUnique({
        where: { customerId: userId }
      });

      if (userCart) {
        const existingItem = await prisma.cartItem.findUnique({
          where: { cartId_productId: { cartId: userCart.id, productId: productId } }
        });

        if (existingItem) {
          const product = await prisma.product.findUnique({ where: { id: productId } });
          let newQuantity = Number(quantity);
          if (newQuantity > product.stock) newQuantity = product.stock;
          if (newQuantity < 1) newQuantity = 1;

          await prisma.cartItem.update({
            where: { id: existingItem.id },
            data: { quantity: newQuantity }
          });
        }
      }
    }

    return res.json({ code: "success", message: "Cập nhật thành công" });
  } catch (err) {
    console.error("[cart/update] Lỗi:", err);
    return res.status(500).json({ code: "error", message: err.message });
  }
});

router.post("/order/create", async (req, res) => {
  try {
    const { name, phone, address, note, paymentMethod, cart, addressType } = req.body;
    let customerId = null;
    const token = req.cookies.token;

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        customerId = decoded.userId; // Lấy ID từ token
      } catch (error) {
        console.log("Token không hợp lệ:", error.message);
      }
    }

    if (!cart || cart.length === 0) {
      return res.status(400).json({ code: "error", message: "Giỏ hàng đang trống!" });
    }

    let subtotal = 0;
    let total = 0;
    const orderItems = cart.map(item => {
      subtotal += item.oldPrice * item.quantity;
      total += item.newPrice * item.quantity;
      return {
        productId: item.id,
        quantity: parseInt(item.quantity),
        price: item.newPrice
      };
    });

    const shippingFee = total > 1000000 ? 0 : 30000;
    const discount = subtotal - total;
    const totalCost = total + shippingFee;

    let recipient = await prisma.recipientInfo.findFirst({
      where: {
        customerId: customerId,
        recipientPhoneNumber: phone,
        address: address
      }
    });

    if (!recipient) {
      recipient = await prisma.recipientInfo.create({
        data: {
          customerId: customerId,
          recipientName: name,
          recipientPhoneNumber: phone,
          address: address,
          recipientType: addressType
        }
      });
    }

    const newOrder = await prisma.$transaction(async (tx) => {
      for (const item of cart) {
        const productId = Number(item.id);
        const quantity = Number(item.quantity);

        if (!Number.isInteger(productId) || productId <= 0 ||
            !Number.isInteger(quantity) || quantity <= 0) {
          throw new Error('Sản phẩm hoặc số lượng không hợp lệ.');
        }

        const result = await tx.product.updateMany({
          where: {
            id: productId,
            status: 'ACTIVE',
            stock: { gte: quantity },
          },
          data: {
            stock: { decrement: quantity },
            sold: { increment: quantity },
          },
        });

        if (result.count === 0) {
          throw new Error('Sản phẩm không tồn tại hoặc không đủ tồn kho.');
        }
        await tx.inventoryTransaction.create({
          data: { type: 'ISSUE', productId, quantity, unitCost: item.newPrice },
        });
      }
      const order = await tx.order.create({
        data: {
          customerId: customerId,
          recipientId: recipient.id,
          status: 'PENDING',
          shippingFee,
          paymentMethod,
          note,
          discount,
          subtotal,
          totalCost,
          items: {
            create: orderItems
          }
        }
      });
      const staff = await tx.user.findMany({ where: { role: { code: { in: ['STAFF', 'SHOP_OWNER'] } }, isActive: true }, select: { id: true, role: { select: { code: true } } } });
      for (const recipient of staff) {
        await notify({ userId: recipient.id, role: recipient.role.code, type: 'NEW_ORDER', message: `Có đơn hàng mới #${order.id}.`, url: '/store/orders', payload: { orderId: order.id } }, tx);
      }
      await tx.auditLog.create({
        data: { actorId: customerId, action: 'CREATE', entityType: 'Order', entityId: order.id, details: { status: 'PENDING' } },
      });
      if (customerId) {
        const userCart = await tx.cart.findUnique({
          where: { customerId: customerId }
        });

        if (userCart) {
          for (const item of orderItems) {
            await tx.cartItem.deleteMany({
              where: {
                cartId: userCart.id,
                productId: item.productId
              }
            });
          }
        }
      }

      return order;
    });

    return res.status(201).json({
      code: "success",
      message: "Đặt hàng thành công",
      newOrder,
    });

  } catch (error) {
    console.error("Lỗi tạo order:", error);

    const isExpectedOrderError = [
      'Sản phẩm không tồn tại hoặc không đủ tồn kho.',
      'Sản phẩm hoặc số lượng không hợp lệ.',
    ].includes(error.message);

    return res.status(isExpectedOrderError ? 400 : 500).json({
      code: "error",
      message: isExpectedOrderError
        ? error.message
        : "Lỗi server khi tạo đơn hàng",
    });
  }
})

router.get("/order/payment/:id", async (req, res) => {
  try {
    const orderId = Number(req.params.id);

    if (isNaN(orderId)) {
      return res.status(400).json({ code: "error", message: "ID không hợp lệ" });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        recipient: true,
        items: {
          include: {
            product: {
              include: {
                pictures: true,
              }
            }
          }
        },
        customer: {
          select: { email: true, fullName: true }
        }
      }
    });

    if (!order) {
      return res.status(404).json({ code: "error", message: "Không tìm thấy đơn hàng" });
    }

    return res.status(200).json({
      code: "success",
      order,
    });

  } catch (error) {
    console.error("Lỗi lấy chi tiết đơn hàng:", error);
    return res.status(500).json({ code: 'error', message: "Lỗi server" });
  }
})

import { VNPay, HashAlgorithm, ProductCode, ignoreLogger, VnpLocale } from 'vnpay';

const vnpay = new VNPay({
  tmnCode: env.vnpayTmnCode,
  secureSecret: env.vnpaySecureSecret,
  vnpayHost: 'https://sandbox.vnpayment.vn',
  queryDrAndRefundHost: 'https://sandbox.vnpayment.vn', // tùy chọn, trường hợp khi url của querydr và refund khác với url khởi tạo thanh toán (thường sẽ sử dụng cho production)

  testMode: true, // tùy chọn, ghi đè vnpayHost thành sandbox nếu là true
  hashAlgorithm: 'SHA512', // tùy chọn

  enableLog: true, // tùy chọn

  loggerFn: ignoreLogger, // tùy chọn

  endpoints: {
    paymentEndpoint: 'paymentv2/vpcpay.html',
    queryDrRefundEndpoint: 'merchant_webapi/api/transaction',
    getBankListEndpoint: 'qrpayauth/api/merchant/get_bank_list',
  }, // tùy chọn
});

function resolveFrontendOrigin(candidate) {
  const fallback = env.clientOrigin.replace(/\/+$/, '');
  if (typeof candidate !== 'string' || !candidate.trim()) return fallback;
  const normalized = candidate.trim().replace(/\/+$/, '');
  if (
    normalized === fallback ||
    /^https:\/\/elec-huni-town(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(normalized) ||
    /^http:\/\/localhost:\d+$/.test(normalized)
  ) {
    return normalized;
  }
  return fallback;
}

// API xử lý đơn hàng
router.post('/order/pay/:id', async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId < 1) {
      return res.status(400).json({ code: 'error', message: 'ID đơn hàng không hợp lệ' });
    }
    const order = await prisma.order.findUnique({
      where: { id: orderId },
    });
    if (!order) {
      return res.status(404).json({ code: 'error', message: 'Không tìm thấy đơn hàng' });
    }
    if (order.paymentMethod !== 'bank' || order.paymentMethodStatus || order.status === 'CANCELLED') {
      return res.status(409).json({ code: 'error', message: 'Đơn hàng không còn hợp lệ để thanh toán VNPay' });
    }
    if (!env.vnpayTmnCode || !env.vnpaySecureSecret) {
      return res.status(503).json({ code: 'error', message: 'Cổng thanh toán chưa được cấu hình' });
    }

    const paymentParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((part) => [part.type, part.value]));
    const paymentCreatedAt = Number(order.paymentCreatedAt || `${paymentParts.year}${paymentParts.month}${paymentParts.day}${paymentParts.hour}${paymentParts.minute}${paymentParts.second}`);
    const frontendOrigin = resolveFrontendOrigin(req.body?.returnOrigin);
    const forwardedIp = typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : '';
    const rawIp = forwardedIp || req.ip || req.socket?.remoteAddress || '127.0.0.1';
    const clientIp = rawIp === '::1' ? '127.0.0.1' : rawIp.replace(/^::ffff:/, '');

    const paymentUrl = vnpay.buildPaymentUrl({
      vnp_Amount: order.totalCost,
      vnp_IpAddr: clientIp,
      vnp_TxnRef: order.id,
      vnp_CreateDate: paymentCreatedAt,
      vnp_OrderInfo: `Thanh toan don hang ${order.id}`,
      vnp_OrderType: ProductCode.Other,
      vnp_ReturnUrl: `${frontendOrigin}/api/backend/vnpay-return`,
      vnp_Locale: VnpLocale.VN,
    });
    await prisma.order.update({ where: { id: orderId }, data: { paymentCreatedAt: String(paymentCreatedAt) } });

    return res.json({
      code: "success",
      paymentUrl,
      order,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Lỗi khi tạo đơn hàng',
      error: error.message,
    });
  }
});

// Route xử lý URL trả về
router.get('/vnpay-return', async (req, res) => {
  try {
    const verifyResult = await vnpay.verifyReturnUrl(req.query);

    if (!verifyResult.isVerified) {
      return res.send('Xác thực tính toàn vẹn dữ liệu thất bại');
    }
    if (!verifyResult.isSuccess) {
      return res.redirect(`/order/payment/${encodeURIComponent(verifyResult.vnp_TxnRef)}?payment=failed`);
    }

    const orderId = verifyResult.vnp_TxnRef;
    const transactionID = verifyResult.vnp_TransactionNo;
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: Number(orderId) } });
      if (!order || order.paymentMethod !== 'bank' || order.status === 'CANCELLED') {
        throw new Error('Đơn hàng không hợp lệ để ghi nhận thanh toán VNPay');
      }
      if (Number(verifyResult.vnp_Amount) !== order.totalCost || !transactionID) {
        throw new Error('Số tiền hoặc mã giao dịch VNPay không khớp đơn hàng');
      }
      if (order.paymentMethodStatus && String(order.transactionID) !== String(transactionID)) {
        throw new Error('Đơn hàng đã được thanh toán bằng giao dịch VNPay khác');
      }
      if (!order.paymentMethodStatus) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            paymentMethodStatus: true,
            transactionID,
            paymentCreatedAt: order.paymentCreatedAt || String(verifyResult.vnp_PayDate || ''),
          },
        });
      }
      await recordSale(tx, order, order.customerId);
    });
    return res.redirect(`/order/payment/${encodeURIComponent(orderId)}?payment=success`);

  } catch (error) {
    console.error('Lỗi xác thực Return URL:', error);
    return res.send('Dữ liệu không hợp lệ');
  }
});

router.get("/checkLogin", async (req, res) => {
  try {
    const token = req.cookies.token;
    if (!token) {
      return res.json({ code: "error", message: "Chưa đăng nhập" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        // role: {
        //   include: {
        //     permissions: {
        //       include: { permission: true }
        //     }
        //   }
        // },
        recipientInfos: true,
      }
    });
    const cart = await getMyCart(user.id);
    res.json({
      code: "success",
      account: user,
      cart,
    });

  } catch (error) {
    console.log(error);
    return res.status(401).json({ message: "Token không hợp lệ hoặc đã hết hạn" });
  }
})

router.post("/comment/create", async (req, res) => {
  try {
    const { productId, rating, content } = req.body;

    let userId = null;
    const token = req.cookies.token;

    if (!token) {
      return res.status(401).json({ code: "error", message: "Vui lòng đăng nhập để đánh giá sản phẩm" });
    }

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      userId = decoded.userId;
    } catch (error) {
      return res.status(401).json({ code: "error", message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại" });
    }
    if (!userId) {
      return res.json({
        code: "error",
        message: "Vui lòng đăng nhập"
      })
    }

    const pId = parseInt(productId);
    const starRating = parseInt(rating);

    await prisma.comment.create({
      data: {
        productId: pId,
        userId: userId,
        content: content,
        rating: starRating,
      }
    });

    const allComments = await prisma.comment.findMany({
      where: {
        productId: pId,
        isActive: true // Chỉ tính những comment đang hiển thị
      }
    });

    let averageRating = 0;
    if (allComments.length > 0) {
      const totalScore = allComments.reduce((sum, c) => sum + (c.rating || 0), 0);
      averageRating = totalScore / allComments.length;
      averageRating = Math.round(averageRating * 10) / 10;
    }

    await prisma.product.update({
      where: { id: pId },
      data: { rate: averageRating }
    });

    return res.status(201).json({
      code: "success",
      message: "Đánh giá sản phẩm thành công",
      newRate: averageRating
    });

  } catch (error) {
    console.error("[comment/create] Lỗi:", error);
    return res.status(500).json({ code: "error", message: "Lỗi server khi tạo đánh giá" });
  }
});

router.post("/search", async (req, res) => {
  try {
    let title = "";
    let page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 12));
    let whereCondition = { status: "ACTIVE" }
    let orderCondition = [{ createdAt: 'desc' }, { id: 'asc' }]
    if (req.query.isFeature === "true") {
      whereCondition.isFeature = true;
      title = "Sản phẩm hot"
    }
    if (typeof req.query.key === 'string' && req.query.key.trim() && req.query.key !== 'null') {
      const searchTerm = req.query.key.trim();
      const keyword = slugify(searchTerm);
      title = `Kết quả tìm kiếm: ${req.query.key}`
      whereCondition.OR = [
        { productName: { contains: searchTerm, mode: 'insensitive' } },
        { slug: { contains: keyword, mode: 'insensitive' } },
        { category: { name: { contains: searchTerm, mode: 'insensitive' } } },
      ];
    }
    if (req.query.tag && req.query.tag !== "null") {
      whereCondition.tags = {
        some: {
          tag: req.query.tag
        }
      };
    }
    if (req.query.sort === 'asc' || req.query.sort === 'desc') {
      orderCondition = [{ newPrice: req.query.sort }, { id: 'asc' }];
    }
    const total = await prisma.product.count({ where: whereCondition });
    const totalPage = Math.ceil(total / limit);
    if (totalPage > 0 && page > totalPage) page = totalPage;
    const skip = (page - 1) * limit;
    const product = await prisma.product.findMany({
      where: whereCondition,
      take: limit,
      skip: skip,
      orderBy: orderCondition,

      include: {
        category: true,
        pictures: true,
        tags: true,
      }
    });
    const allTags = product.flatMap(p => p.tags.map(t => t.tag));
    const uniqueTags = [...new Set(allTags)];
    // Trả về kết quả
    return res.json({
      code: "success",
      productList: product,
      title,
      tags: uniqueTags,
      pagination: {
        limit: limit,
        page: page,
        totalPage: Math.ceil(total / limit),
      }
    });

  } catch (error) {
    console.error("Lỗi lấy sản phẩm theo slug:", error);
    return res.status(500).json({
      code: "error",
      message: "Lỗi server"
    });
  }
})


export default router;
