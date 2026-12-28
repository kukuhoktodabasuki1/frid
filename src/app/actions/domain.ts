"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/guards";
import { canAccessSession, canAccessStudent, isTenantWide } from "@/lib/access";
import { PERMISSIONS } from "@/lib/permissions";

function deny() {
  redirect("/dashboard?error=forbidden");
}

function dateOnly(value: FormDataEntryValue | null) {
  const s = String(value || "");
  return s ? new Date(`${s}T00:00:00.000Z`) : new Date();
}

async function requireStudentAccess(
  context: Awaited<ReturnType<typeof requirePermission>>,
  studentId: string,
  capability: Parameters<typeof canAccessStudent>[2] = "view",
) {
  if (!(await canAccessStudent(context, studentId, capability))) deny();
}

async function requireSessionAccess(
  context: Awaited<ReturnType<typeof requirePermission>>,
  sessionId: string,
) {
  if (!(await canAccessSession(context, sessionId))) deny();
}

export async function createStudent(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_CREATE);
  const name = String(formData.get("name") || "").trim();
  if (!name) return;
  const branchId = String(formData.get("branchId") || "") || null;
  if (branchId && !isTenantWide(context) && !context.branchIds.includes(branchId)) deny();

  await prisma.student.create({
    data: {
      tenantId: context.tenantId,
      branchId,
      name,
      code: String(formData.get("code") || "").trim() || null,
      school: String(formData.get("school") || "").trim() || null,
      level: String(formData.get("level") || "").trim() || null,
      phone: String(formData.get("phone") || "").trim() || null,
      parentName: String(formData.get("parentName") || "").trim() || null,
      status: "active",
    },
  });
  await prisma.auditLog.create({
    data: {
      tenantId: context.tenantId,
      actorId: context.userId,
      action: "student.create",
      entityType: "student",
      entityId: name,
      afterJson: JSON.stringify({ name, branchId }),
    },
  });
  revalidatePath("/students");
}

export async function updateStudentStatus(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_STUDENT_UPDATE);
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "active");
  await requireStudentAccess(context, id);
  const student = await prisma.student.findFirst({ where: { id, tenantId: context.tenantId } });
  if (!student) return;
  await prisma.$transaction([
    prisma.student.update({ where: { id: student.id }, data: { status } }),
    prisma.studentStatusHistory.create({
      data: {
        tenantId: context.tenantId,
        studentId: student.id,
        fromStatus: student.status,
        toStatus: status,
        reason: String(formData.get("reason") || "").trim() || null,
        changedBy: context.userId,
      },
    }),
    prisma.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "student.status",
        entityType: "student",
        entityId: student.id,
        beforeJson: JSON.stringify({ status: student.status }),
        afterJson: JSON.stringify({ status }),
      },
    }),
  ]);
  revalidatePath("/students");
  revalidatePath(`/students/${student.id}`);
}

export async function createPackage(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PACKAGE_CREATE);
  const name = String(formData.get("name") || "").trim();
  if (!name) return;
  const subjectId = String(formData.get("subjectId") || "") || null;
  await prisma.package.create({
    data: {
      tenantId: context.tenantId,
      name,
      description: String(formData.get("description") || "").trim() || null,
      type: String(formData.get("type") || "regular"),
      mode: String(formData.get("mode") || "offline"),
      subjectId,
      price: Number(formData.get("price") || 0),
      sessionQuota: Number(formData.get("sessionQuota") || 1),
      validityDays: Number(formData.get("validityDays") || 30),
    },
  });
  revalidatePath("/packages");
}

export async function createTutor(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_USER_CREATE);
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!name || !email) return;
  const bcrypt = (await import("bcryptjs")).default;
  const branchId = String(formData.get("branchId") || "") || null;
  if (branchId && !isTenantWide(context) && !context.branchIds.includes(branchId)) deny();

  const user = await prisma.user.create({
    data: {
      tenantId: context.tenantId,
      email,
      name,
      passwordHash: await bcrypt.hash("tutor123", 10),
      status: "active",
    },
  });
  const role = await prisma.role.findFirst({ where: { tenantId: context.tenantId, name: "TUTOR" } });
  if (!role) return deny();
  await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
  if (branchId) {
    await prisma.userBranchAssignment.create({
      data: { tenantId: context.tenantId, userId: user.id, branchId },
    });
  }
  await prisma.tutor.create({
    data: {
      tenantId: context.tenantId,
      userId: user.id,
      bio: String(formData.get("bio") || "").trim() || null,
    },
  });
  revalidatePath("/tutors");
}

export async function assignPackage(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_INVOICE_CREATE);
  const studentId = String(formData.get("studentId") || "");
  const packageId = String(formData.get("packageId") || "");
  await requireStudentAccess(context, studentId, "pay");
  const pkg = await prisma.package.findFirst({ where: { id: packageId, tenantId: context.tenantId } });
  const student = await prisma.student.findFirst({ where: { id: studentId, tenantId: context.tenantId } });
  if (!pkg || !student) return;
  const startsAt = dateOnly(formData.get("startsAt"));
  const expiresAt = new Date(startsAt.getTime() + pkg.validityDays * 86400000);
  await prisma.$transaction(async (tx) => {
    const sp = await tx.studentPackage.create({
      data: {
        tenantId: context.tenantId,
        studentId,
        packageId,
        totalQuota: pkg.sessionQuota,
        remainingQuota: pkg.sessionQuota,
        startsAt,
        expiresAt,
        status: "active",
      },
    });
    const invoiceNo = `INV-${Date.now().toString().slice(-8)}`;
    const total = pkg.price;
    const invoice = await tx.invoice.create({
      data: {
        tenantId: context.tenantId,
        studentId,
        number: invoiceNo,
        status: "issued",
        subtotal: total,
        totalAmount: total,
        balanceAmount: total,
      },
    });
    await tx.invoiceItem.create({
      data: {
        tenantId: context.tenantId,
        invoiceId: invoice.id,
        studentPackageId: sp.id,
        packageId: pkg.id,
        description: pkg.name,
        qty: 1,
        unitPrice: pkg.price,
        amount: pkg.price,
      },
    });
    await tx.studentPackage.update({ where: { id: sp.id }, data: { invoiceId: invoice.id } });
    await tx.entitlementLedger.create({
      data: {
        tenantId: context.tenantId,
        studentPackageId: sp.id,
        studentId,
        type: "credit",
        delta: pkg.sessionQuota,
        balanceBefore: 0,
        balanceAfter: pkg.sessionQuota,
        reason: "purchase_credit",
        idempotencyKey: `assign:${sp.id}:credit`,
        actorId: context.userId,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "package.assign",
        entityType: "studentPackage",
        entityId: sp.id,
        afterJson: JSON.stringify({ studentId, packageId, quota: pkg.sessionQuota }),
      },
    });
  });
  revalidatePath("/students");
  revalidatePath("/invoices");
}

export async function createClass(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_CLASS_CREATE);
  const name = String(formData.get("name") || "").trim();
  const subjectId = String(formData.get("subjectId") || "");
  if (!name || !subjectId) return;
  const branchId = String(formData.get("branchId") || "") || null;
  const tutorId = String(formData.get("tutorId") || "") || null;
  if (branchId && !isTenantWide(context) && !context.branchIds.includes(branchId)) deny();
  if (tutorId && context.tutorId && tutorId !== context.tutorId) deny();

  await prisma.class.create({
    data: {
      tenantId: context.tenantId,
      branchId,
      name,
      subjectId,
      tutorId,
      packageId: String(formData.get("packageId") || "") || null,
      mode: String(formData.get("mode") || "offline"),
      capacity: Number(formData.get("capacity") || 10),
    },
  });
  revalidatePath("/classes");
}

export async function enrollStudent(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ENROLLMENT_CREATE);
  const classId = String(formData.get("classId") || "");
  const studentId = String(formData.get("studentId") || "");
  const [className, student] = await Promise.all([
    prisma.class.findFirst({ where: { id: classId, tenantId: context.tenantId } }),
    prisma.student.findFirst({ where: { id: studentId, tenantId: context.tenantId } }),
  ]);
  if (!className || !student) return;
  await requireStudentAccess(context, studentId, "book");
  if (context.tutorId && className.tutorId !== context.tutorId) deny();
  if (
    !isTenantWide(context) &&
    className.branchId &&
    !context.branchIds.includes(className.branchId)
  ) {
    deny();
  }
  await prisma.classStudent.upsert({
    where: { classId_studentId: { classId, studentId } },
    update: {},
    create: { classId, studentId },
  });
  revalidatePath("/classes");
}

export async function createSession(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_SCHEDULE_CREATE);
  const classId = String(formData.get("classId") || "") || null;
  const subjectId = String(formData.get("subjectId") || "") || null;
  const tutorId = String(formData.get("tutorId") || "") || null;
  const studentId = String(formData.get("studentId") || "") || null;
  const startsAt = new Date(String(formData.get("startsAt") || ""));
  const endsAt = new Date(String(formData.get("endsAt") || ""));
  if (!classId && !subjectId) return;
  if (!classId && !studentId) return;
  if (
    Number.isNaN(startsAt.getTime()) ||
    Number.isNaN(endsAt.getTime()) ||
    endsAt <= startsAt
  ) {
    return;
  }
  if (context.tutorId && tutorId && tutorId !== context.tutorId) deny();

  let branchId: string | null = null;
  if (classId) {
    const validClass = await prisma.class.findFirst({ where: { id: classId, tenantId: context.tenantId } });
    if (!validClass) return;
    branchId = validClass.branchId;
    if (context.tutorId && validClass.tutorId !== context.tutorId) deny();
    if (!isTenantWide(context) && branchId && !context.branchIds.includes(branchId)) deny();
  }
  if (subjectId) {
    const validSubject = await prisma.subject.findFirst({ where: { id: subjectId, tenantId: context.tenantId } });
    if (!validSubject) return;
  }
  if (!classId && studentId) {
    const student = await prisma.student.findFirst({ where: { id: studentId, tenantId: context.tenantId } });
    if (!student) return;
    await requireStudentAccess(context, studentId, "book");
    branchId = student.branchId;
  }
  await prisma.session.create({
    data: {
      tenantId: context.tenantId,
      branchId,
      classId,
      subjectId,
      tutorId,
      studentId: classId ? null : studentId,
      type: classId ? "group" : "private",
      mode: String(formData.get("mode") || "offline"),
      startsAt,
      endsAt,
      meetingUrl: String(formData.get("meetingUrl") || "").trim() || null,
      status: "scheduled",
    },
  });
  revalidatePath("/classes");
  revalidatePath("/dashboard");
}

export async function markAttendance(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ATTENDANCE_CREATE);
  const sessionId = String(formData.get("sessionId") || "");
  const studentId = String(formData.get("studentId") || "");
  const status = String(formData.get("status") || "present");
  const allowed = ["present", "excused", "sick", "absent"];
  if (!allowed.includes(status)) return;
  await requireSessionAccess(context, sessionId);
  await requireStudentAccess(context, studentId, "attendance");
  const session = await prisma.session.findFirst({
    where: { id: sessionId, tenantId: context.tenantId },
    include: { class: { include: { enrollments: true } } },
  });
  if (!session || session.status === "done") return;
  if (session.classId) {
    if (!session.class?.enrollments.some((enrollment) => enrollment.studentId === studentId)) deny();
  } else if (session.studentId !== studentId) {
    deny();
  }
  await prisma.sessionAttendance.upsert({
    where: { sessionId_studentId: { sessionId, studentId } },
    update: { status, markedById: context.userId, markedAt: new Date() },
    create: {
      tenantId: context.tenantId,
      sessionId,
      studentId,
      status,
      markedById: context.userId,
    },
  });
  revalidatePath("/classes");
}

export async function markSessionDone(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_ATTENDANCE_UPDATE);
  const sessionId = String(formData.get("sessionId") || "");
  const summary = String(formData.get("summary") || "").trim();
  await requireSessionAccess(context, sessionId);
  await prisma.$transaction(async (tx) => {
    const session = await tx.session.findFirst({ where: { id: sessionId, tenantId: context.tenantId } });
    if (!session || session.status === "done") return;
    if (session.studentId) {
      await tx.sessionAttendance.upsert({
        where: { sessionId_studentId: { sessionId, studentId: session.studentId } },
        update: {},
        create: {
          tenantId: context.tenantId,
          sessionId,
          studentId: session.studentId,
          status: "present",
          markedById: context.userId,
        },
      });
    }
    const present = await tx.sessionAttendance.findMany({ where: { sessionId, status: "present" } });
    for (const att of present) {
      const packages = await tx.studentPackage.findMany({
        where: {
          tenantId: context.tenantId,
          studentId: att.studentId,
          status: "active",
          remainingQuota: { gt: 0 },
          startsAt: { lte: session.startsAt },
          expiresAt: { gte: session.startsAt },
        },
        orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }],
      });
      const pkg = packages[0];
      if (!pkg) continue;
      const key = `sessiondone:${sessionId}:${att.studentId}:${pkg.id}:debit`;
      const existing = await tx.entitlementLedger.findUnique({
        where: {
          tenantId_idempotencyKey: { tenantId: context.tenantId, idempotencyKey: key },
        },
      });
      if (existing) continue;
      await tx.entitlementLedger.create({
        data: {
          tenantId: context.tenantId,
          studentPackageId: pkg.id,
          studentId: att.studentId,
          sessionId,
          type: "debit",
          delta: -1,
          balanceBefore: pkg.remainingQuota,
          balanceAfter: pkg.remainingQuota - 1,
          reason: "session_done",
          idempotencyKey: key,
          actorId: context.userId,
        },
      });
      const remaining = pkg.remainingQuota - 1;
      await tx.studentPackage.update({
        where: { id: pkg.id },
        data: {
          remainingQuota: remaining,
          usedQuota: { increment: 1 },
          status: remaining === 0 ? "depleted" : "active",
        },
      });
    }
    await tx.session.update({ where: { id: sessionId }, data: { status: "done", doneAt: new Date() } });
    if (summary) await tx.sessionNote.create({ data: { sessionId, tutorId: context.userId, summary } });
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "session.done",
        entityType: "session",
        entityId: sessionId,
        afterJson: JSON.stringify({ present: present.length }),
      },
    });
  });
  revalidatePath("/classes");
  revalidatePath("/students");
}

export async function recordPayment(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PAYMENT_CREATE);
  const invoiceId = String(formData.get("invoiceId") || "");
  const amount = Math.round(Number(formData.get("amount") || 0));
  const method = String(formData.get("method") || "bank_transfer");
  const referenceNo = String(formData.get("referenceNo") || "").trim() || null;
  if (!invoiceId || !Number.isInteger(amount) || amount <= 0) {
    redirect(`/payments?error=${encodeURIComponent("Nominal pembayaran tidak valid.")}`);
  }
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, tenantId: context.tenantId },
  });
  if (!invoice) redirect(`/payments?error=${encodeURIComponent("Invoice tidak ditemukan.")}`);
  await requireStudentAccess(context, invoice.studentId, "pay");

  let errorMessage = "";
  await prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, tenantId: context.tenantId } });
    if (!inv || ["paid", "void"].includes(inv.status)) {
      errorMessage = "Invoice sudah lunas atau tidak dapat menerima pembayaran.";
      return;
    }
    const pendingAgg = await tx.payment.aggregate({
      where: { invoiceId: inv.id, status: "pending" },
      _sum: { amount: true },
    });
    const available = Math.max(0, inv.balanceAmount - (pendingAgg._sum.amount || 0));
    if (amount > available) {
      errorMessage = `Jumlah pembayaran melebihi sisa tagihan yang dapat diajukan (Rp ${available.toLocaleString("id-ID")}). Cek pembayaran yang masih pending.`;
      return;
    }
    await tx.payment.create({
      data: {
        tenantId: context.tenantId,
        invoiceId,
        studentId: inv.studentId,
        method,
        amount,
        status: "pending",
        referenceNo,
        proofNote: String(formData.get("proofNote") || "").trim() || null,
        submittedById: context.userId,
        idempotencyKey: `pay:${invoiceId}:${context.userId}:${Date.now()}`,
      },
    });
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "payment.record",
        entityType: "invoice",
        entityId: invoiceId,
        afterJson: JSON.stringify({ amount, method, referenceNo }),
      },
    });
  });

  if (errorMessage) redirect(`/payments?error=${encodeURIComponent(errorMessage)}`);
  revalidatePath("/payments");
  revalidatePath("/invoices");
  revalidatePath("/portal");
  redirect(`/payments?ok=${encodeURIComponent("Pembayaran dicatat sebagai pending dan menunggu verifikasi.")}`);
}

export async function verifyPayment(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TENANT_PAYMENT_UPDATE);
  const paymentId = String(formData.get("paymentId") || "");
  const reject = formData.get("reject") === "1";
  let errorMessage = "";
  let successMessage = "";
  const startOfToday = new Date(new Date().setHours(0, 0, 0, 0));

  await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, tenantId: context.tenantId, status: "pending" },
    });
    if (!payment) {
      errorMessage = "Pembayaran tidak ditemukan atau sudah diproses sebelumnya.";
      return;
    }
    if (reject) {
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: "rejected",
          verifiedById: context.userId,
          verifiedAt: new Date(),
          rejectedReason: String(formData.get("reason") || "Ditolak admin"),
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: context.tenantId,
          actorId: context.userId,
          action: "payment.reject",
          entityType: "payment",
          entityId: paymentId,
        },
      });
      successMessage = "Pembayaran ditolak.";
      return;
    }
    const invoice = await tx.invoice.findFirst({
      where: { id: payment.invoiceId, tenantId: context.tenantId },
    });
    if (!invoice || ["void", "paid"].includes(invoice.status)) {
      errorMessage = "Invoice sudah tidak dapat menerima pembayaran. Silakan Tolak pengajuan ini.";
      return;
    }
    if (payment.amount > invoice.balanceAmount) {
      errorMessage = `Nominal pembayaran (Rp ${payment.amount.toLocaleString("id-ID")}) melebihi sisa tagihan (Rp ${invoice.balanceAmount.toLocaleString("id-ID")}). Silakan Tolak pembayaran ini.`;
      return;
    }
    await tx.payment.update({
      where: { id: paymentId },
      data: { status: "verified", verifiedById: context.userId, verifiedAt: new Date() },
    });
    const paid = invoice.paidAmount + payment.amount;
    const total = invoice.totalAmount;
    const nextStatus = paid >= total
      ? "paid"
      : invoice.dueDate && invoice.dueDate < startOfToday
        ? "overdue"
        : "partial";
    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        paidAmount: paid,
        balanceAmount: total - paid,
        status: nextStatus,
      },
    });
    if (paid >= total) {
      await tx.studentPackage.updateMany({
        where: { invoiceId: invoice.id, status: "pending" },
        data: { status: "active" },
      });
    }
    await tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        actorId: context.userId,
        action: "payment.verify",
        entityType: "payment",
        entityId: paymentId,
        afterJson: JSON.stringify({ invoiceNumber: invoice.number, amount: payment.amount, invoiceStatus: nextStatus }),
      },
    });
    successMessage = `Pembayaran Rp ${payment.amount.toLocaleString("id-ID")} terverifikasi. Status invoice ${invoice.number}: ${nextStatus}.`;
  });

  if (errorMessage) redirect(`/payments?error=${encodeURIComponent(errorMessage)}`);
  revalidatePath("/payments");
  revalidatePath("/invoices");
  revalidatePath("/portal");
  revalidatePath("/dashboard");
  if (successMessage) redirect(`/payments?ok=${encodeURIComponent(successMessage)}`);
}

export async function createNotification() {
  // Placeholder for notification adapter; not used in MVP slice.
  await requirePermission(PERMISSIONS.TENANT_SETTINGS_READ);
}
