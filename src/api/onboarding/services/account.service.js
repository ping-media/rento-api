const {
  getTokens,
  verify,
  getAllUsers,
  getAllUsersAdmin,
  getAllDataCount,
  sendOtps,
  getUserPeersData,
  earlyAccess,
  pushNotification,
  updateUser,
  saveUser,
  getUserProfile,
  createConfig,
  getConfig,
  getPreferences,
  updatePreferences,
  createPlan,
  searchUser,
  updateImage,
  getUserByContact,
  addOrUpdateMobileToken,
  updateStationInfo,
  getCustomerKycStatus,
  updateUserByAdmin,
  changeUserToManager,
  getUserExport,
  getManagersWithAssignment,
} = require("../models/account.model");

exports.updateUser = async (req, res) => {
  try {
    //req.body['userId'] = req.user.id
    const result = await updateUser(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.addOrUpdateMobileToken = async (req, res) => {
  try {
    //req.body['userId'] = req.user.id
    const result = await addOrUpdateMobileToken(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const result = await getAllUsers(req.query);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getUserExport = async (req, res) => {
  try {
    const result = await getUserExport(req.query);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.customerKycStatus = async (req, res) => {
  try {
    const result = await getCustomerKycStatus(req.query);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getAllUsersAdmin = async (req, res) => {
  try {
    const result = await getAllUsersAdmin(req.query);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getManagersWithAssignment = async (req, res) => {
  try {
    const result = await getManagersWithAssignment(req.query);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({ message: err.message, status: 400 });
  }
};

exports.updateStationInfo = async (req, res) => {
  try {
    const result = await updateStationInfo(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getAllDataCount = async (req, res) => {
  try {
    const result = await getAllDataCount(req.query);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.saveUser = async (req, res) => {
  try {
    if (req.body.userType === "admin") {
      return res.status(200).json({
        status: 403,
        message: "Creating or updating an admin is not allowed",
      });
    }
    const result = await saveUser(req.body, req.user);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.updateUserByAdmin = async (req, res) => {
  try {
    const { userType } = req.user;
    if (userType !== "admin") {
      return res.status(200).json({
        success: false,
        status: 401,
        message: "unauthorized access",
      });
    }
    const result = await updateUserByAdmin(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.changeUserToManager = async (req, res) => {
  try {
    const result = await changeUserToManager(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.updateImage = async (req, res) => {
  try {
    const result = await updateImage(req);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getUserByContact = async (req, res) => {
  try {
    //req.body['userId'] = req.user.id
    const result = await getUserByContact(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

// exports.sendOtps = async (req, res) => {
//   try {
//     //req.body['userId'] = req.user.id
//    const {contact} = req.body;
//     const result = await sendOtps(contact);
//     return res.status(200).json(result);
//   } catch (err) {
//     return res.status(400).json({
//       message: err.message,

//       status: 400,
//     });
//   }
// }

// exports.verify = async (req, res) => {
//   try {
//     //req.body['userId'] = req.user.id
//     const result = await verify(req.body);
//     return res.status(200).json(result);
//   } catch (err) {
//     return res.status(400).json({
//       message: err.message,
//       name: err.name,
//       stack: err.stack,
//       status: 400,
//     });
//   }
// }

exports.getUserProfile = async (req, res) => {
  try {
    const result = await getUserProfile(req.user.id);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.createConfig = async (req, res) => {
  try {
    const result = await createConfig(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getConfig = async (req, res) => {
  try {
    const result = await getConfig(req.query.type);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getPreferences = async (req, res) => {
  try {
    const result = await getPreferences(req.user.id);
    return res.status(result.status).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.updatePreferences = async (req, res) => {
  try {
    req.body["userId"] = req.user.id;
    const result = await updatePreferences(req.body);
    return res.status(result.status).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.searchUser = async (req, res) => {
  try {
    //req.body['userId'] = req.user.id
    const result = await searchUser(req.body);
    return res.status(result.status).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.createPlan = async (req, res) => {
  try {
    const result = await createPlan(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.pushNotification = async (req, res) => {
  try {
    const result = await pushNotification(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getTokens = async (req, res) => {
  try {
    const result = await getTokens();
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.earlyAccess = async (req, res) => {
  try {
    const result = await earlyAccess(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};

exports.getUserPeersData = async (req, res) => {
  try {
    const result = await getUserPeersData(req.query);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({
      message: err.message,
      name: err.name,
      stack: err.stack,
      status: 400,
    });
  }
};
