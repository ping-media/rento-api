// import files
const { sendEmail } = require("../../../utils/email/index");
const Station = require("../../../db/schemas/onboarding/station.schema");

// import packages
require("dotenv").config();
const JWT = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const moment = require("moment");
const { mongoose } = require("mongoose");
const ObjectId = mongoose.Types.ObjectId;

const { OTP_EXPIRY_TIME, BCRYPT_TOKEN } = process.env;
const num = parseInt(OTP_EXPIRY_TIME);

// import errors
const errorMessages = require("../errors/errors");
const { sendMessage } = require("../../../utils/Phone");
const User = require("../../../db/schemas/onboarding/user.schema");
const { generateAuthToken } = require("../../../utils/token.util");

async function loginUser({ contact, countryCode, email }) {
  // check user is exit or not in database
  const otp = Math.floor(1000 + Math.random() * 9000);
  let result = "";
  if (email) {
    result = await User.findOne({ email });
  } else {
    result = await User.findOne({ contact, countryCode });
  }
  if (!result) {
    if (email) {
      await sendEmail(
        email,
        "Viberzone login otp",
        "<b>Please use this otp to authenticate vibezone </b>" + otp,
      );
    } else {
      await sendMessage(process.env.OTP_TEMPLATE, otp, contact, countryCode);
    }
    // create user
    const userData = {
      email: email || "",
      contact: contact || "",
      userType: "USER",
      countryCode: countryCode || "",
      otp,
      otpExpire: moment().add(num, "minutes"),
      createdAt: moment().toISOString(),
      updatedAt: moment().toISOString(),
    };
    const newUser = new User(userData);
    const savedUser = await newUser.save();
    return savedUser;
  }
  if (email) {
    await sendEmail(
      email,
      "Viberzone login otp",
      "<b>Please use this otp to authenticate vibezone </b>" + otp,
    );
  } else {
    await sendMessage(process.env.OTP_TEMPLATE, otp, contact, countryCode);
  }
  // update user table

  const userData = {
    otp,
    otpExpire: moment().add(num, "minutes"),
    updatedAt: moment().toISOString(),
  };
  const updatedUser = await User.findByIdAndUpdate(result._id, userData, {
    new: true,
  });
  return updatedUser;
}

async function guestLogin({ ip }) {
  // create user
  const userData = {
    UserType: "GUEST",
    ip,
    otpExpire: moment().add(num, "minutes"),
    createdAt: moment().toISOString(),
    updatedAt: moment().toISOString(),
  };
  const newUser = new User(userData);
  const savedUser = await newUser.save();
  return savedUser;
}

async function adminLogin({ email, password }) {
  const obj = {
    status: 200,
    message: "Admin logged in successfully",
    data: [],
    token: "",
    Station: [],
  };
  if (email && password) {
    // Find the user by email
    const result = await User.findOne({ email });
    let stationData;
    if (result) {
      const { userType, _id } = result;

      if (userType == "customer") {
        obj.status = 401;
        obj.message = "Invalid user";
        return obj;
      }

      if (userType == "manager") {
        stationData = await Station.findOne({
          $or: [{ userId: _id }, { fleetIds: _id }],
        }).select(" stationName stationId locationId");
      }
    }
    if (!result) {
      obj.status = 401;
      obj.message = "User Not Found.";
      return obj;
    }

    if (result.status == "inactive") {
      obj.status = 401;
      obj.message = "User not Active";
      return obj;
    }

    // Compare the provided password with the stored hash
    const isMatch = bcrypt.compareSync(password, result.password);

    if (!isMatch) {
      obj.status = 401;
      obj.message = "Invalid credentials";
      return obj;
    }

    if (result.userType == "manager" && !stationData) {
      obj.status = 403;
      obj.message = "No station is assigned to this manager";
      return obj;
    }

    // const token = JWT.sign(
    //   {
    //     id: result._id,
    //     userType: result.userType,
    //     firstName: result.firstName,
    //   },
    //   BCRYPT_TOKEN,
    //   {
    //     expiresIn: "43200m",
    //   },
    // );
    const token = generateAuthToken(result);

    const { password: dbPassword, ...rest } = result.toObject();
    obj.data = rest;
    obj.token = token;
    obj.Station = stationData || null;
  } else {
    obj.status = 401;
    obj.message = "Invalid data or something is missing";
  }
  return obj;
}

async function refreshToken({ refreshToken }) {
  const obj = {
    status: 200,
    message: "Token refreshed successfully",
    accessToken: "",
  };

  if (!refreshToken) {
    return { status: 401, message: "No refresh token" };
  }

  try {
    const decoded = JWT.verify(refreshToken, BCRYPT_TOKEN);

    if (decoded.type !== "refresh") {
      return { status: 403, message: "Invalid refresh token" };
    }

    const user = await User.findOne({ _id: decoded.id });

    if (!user || user.status !== "active") {
      return { status: 403, message: "User not found or inactive" };
    }

    const isValid = await bcrypt.compare(token, user.refreshToken);
    if (!isValid) {
      return { status: 403, message: "Invalid refresh token" };
    }

    const newToken = JWT.sign({ id: user._id }, BCRYPT_TOKEN, {
      expiresIn: "15m",
    });

    obj.token = newToken;
    return obj;
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return { status: 401, message: "Session expired, please login again" };
    }
    return { status: 401, message: "Invalid token, please login again" };
  }
}

async function logout({ refreshToken }) {
  // const token = req.cookies?.refreshToken;

  if (refreshToken) {
    // Clear refresh token from DB
    const decoded = JWT.verify(refreshToken, process.env.BCRYPT_TOKEN);
    await User.findByIdAndUpdate(decoded.id, { refreshToken: null });
  }

  res.clearCookie("refreshToken");
  return { status: 200, message: "Logged out successfully" };
}

async function updateProfile({
  _id,
  firstName,
  lastName,
  email,
  contact,
  altContact,
  // password,
}) {
  const obj = {
    status: 200,
    message: "Profile updated successfully",
    data: [],
    token: "",
    Station: null,
  };

  if (!_id) {
    obj.status = 400;
    obj.message = "User ID is required.";
    return obj;
  }

  const user = await User.findById(_id);
  if (!user) {
    obj.status = 404;
    obj.message = "User not found.";
    return obj;
  }

  if (user.status === "inactive") {
    obj.status = 403;
    obj.message = "User is not active.";
    return obj;
  }

  const updateFields = {};
  if (firstName) updateFields.firstName = firstName;
  if (lastName) updateFields.lastName = lastName;
  if (email) updateFields.email = email;
  if (contact) updateFields.contact = contact;
  if (altContact) updateFields.altContact = altContact;
  // if (password) updateFields.password = bcrypt.hashSync(password, 10);

  const updatedUser = await User.findByIdAndUpdate(_id, updateFields, {
    new: true,
  });

  const { password: _, ...userData } = updatedUser.toObject();

  let stationData = null;
  if (user.userType === "manager") {
    stationData = await Station.findOne({ userId: _id }).select(
      "stationName stationId locationId",
    );
  }

  // const token = JWT.sign({ id: _id }, BCRYPT_TOKEN, {
  //   expiresIn: "43200m",
  // });
  const token = generateAuthToken(updatedUser);

  obj.data = userData;
  obj.token = token;
  obj.Station = stationData;

  return obj;
}

async function changePassword({ _id, currentPassword, newPassword }) {
  const obj = {
    status: 200,
    message: "Password changed successfully",
  };

  if (!_id) {
    obj.status = 400;
    obj.message = "User ID is required.";
    return obj;
  }

  if (!currentPassword || !newPassword) {
    obj.status = 400;
    obj.message = "Current password and new password are required.";
    return obj;
  }

  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,20}$/;

  if (!passwordRegex.test(newPassword)) {
    obj.status = 400;
    obj.message =
      "Password must be 8-20 characters and contain at least one uppercase letter, one lowercase letter, one number, and one special character (@$!%*?&).";
    return obj;
  }

  if (currentPassword === newPassword) {
    obj.status = 400;
    obj.message = "New password must be different from the current password.";
    return obj;
  }

  const user = await User.findById(_id);
  if (!user) {
    obj.status = 404;
    obj.message = "User not found.";
    return obj;
  }

  if (user.status === "inactive") {
    obj.status = 403;
    obj.message = "User is not active.";
    return obj;
  }

  const isMatch = bcrypt.compareSync(currentPassword, user.password);
  if (!isMatch) {
    obj.status = 401;
    obj.message = "Current password is incorrect.";
    return obj;
  }

  user.password = bcrypt.hashSync(newPassword, 10);
  await user.save();

  return obj;
}

async function logOut({ email, password }) {
  const obj = {
    status: 200,
    message: "data fetched successfully",
    data: [],
    token: "",
  };
  if (email && password) {
    const result = await User.findOne({ email, password }, { password: 0 });
    if (!result) {
      obj.status = 401;
      obj.message = "invalid credentials";
      return obj;
    }
    // const token = JWT.sign({ id: result._id }, BCRYPT_TOKEN);
    obj.data = result;
    // obj.token = token;
  } else {
    obj.status = 401;
    obj.message = "Invalid data or something is missing";
  }
  return obj;
}

async function verifyOtp({ otp, contact, email }) {
  let userCred = { contact };
  if (email) {
    userCred = { email };
  }
  const result = await User.findOne({ ...userCred, otp });
  if (!result) {
    throw new Error(errorMessages.USER_NOT_FOUND);
  }

  // check otp expire or not
  if (moment().isAfter(result.otpExpire)) {
    throw new Error(errorMessages.OTP_EXPIRED);
  }

  // check otp match or not
  if (result.otp !== otp) {
    throw new Error(errorMessages.OTP_NOT_MATCH);
  }

  // provide token
  const token = generateAuthToken(result);

  return {
    user: result,
    token,
    status: !result.name ? false : true,
  };
}

async function resendOtp({ Contact, email }) {
  let userCred = { Contact };
  if (email) {
    userCred = { email };
  }
  const result = await User.findOne({ userCred });
  if (!result) {
    throw new Error(errorMessages.USER_NOT_FOUND);
  }

  // send otp to user
  const otp = Math.floor(1000 + Math.random() * 9000);
  // need to add country code
  if (email) {
    await sendEmail(
      email,
      "Viberzone login otp",
      "<b>Please use this otp to authenticate vibezone </b>" + otp,
    );
  } else {
    await sendMessage(process.env.OTP_TEMPLATE, otp, Contact);
  }
  // update user table
  const userData = {
    otp,
    otpExpire: moment().add(num, "minutes"),
    updatedAt: moment().toISOString(),
  };

  const updatedUser = await User.findByIdAndUpdate(result._id, userData, {
    new: true,
  });
  return updatedUser;
}

module.exports = {
  loginUser,
  updateProfile,
  changePassword,
  adminLogin,
  guestLogin,
  logout,
  logOut,
  verifyOtp,
  resendOtp,
  refreshToken,
};
