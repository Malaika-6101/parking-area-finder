// utils/receiptHelper.js
exports.formatReceipt = (resId, userName, amount, method, vehicleNo, accountNo) => {
  // Mask the account number (e.g., 03001234567 -> ******4567)
  const masked = accountNo ? `******${accountNo.toString().slice(-4)}` : "N/A";

  return {
    title: "Spot Finder Official Receipt",
    reservationId: resId,
    vehicleNumber: vehicleNo.toUpperCase(), // Main key for the Guard
    customer: userName,
    amount: `${amount} PKR`,
    paymentMethod: method,
    paidVia: masked, // Shows user which account they used
    date: new Date().toLocaleDateString(),
    time: new Date().toLocaleTimeString(),
    footer: "Show this screen to the Guard at the gate."
  };
};