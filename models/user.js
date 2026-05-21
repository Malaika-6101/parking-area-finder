
class User {
  constructor(email, username, password, phone, userId) {
    this.userId = userId; // sequential ID from transaction
    this.email = email;
    this.username = username;
    this.password = password;
    this.phone = phone || null;
    this.status = true;
    this.role = "user";
    this.createdAt = new Date();
  }
}

module.exports = User;
